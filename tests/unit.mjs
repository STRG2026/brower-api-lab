import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { test } from 'node:test';
import { Router } from '../js/router.js';
import { ParticleCanvas } from '../js/canvas.js';

const workerSource = readFileSync(new URL('../js/workers/computation.worker.js', import.meta.url), 'utf8');

function compute(limit) {
  return new Promise((resolve, reject) => {
    // Адаптер позволяет проверять тот же исходный код воркера в отдельном потоке Node.js.
    const worker = new Worker(
      'const { parentPort } = require("node:worker_threads");' +
      'global.self = { postMessage: value => parentPort.postMessage(value) };' +
      workerSource + '\nparentPort.on("message", data => self.onmessage({ data }));',
      { eval: true }
    );
    const progress = [];
    worker.on('error', reject);
    worker.on('message', message => {
      if (message.type === 'progress') progress.push(message.value);
      else {
        worker.terminate();
        resolve({ ...message, progress });
      }
    });
    worker.postMessage({ type: 'compute', limit });
  });
}

test('Поиск простых чисел на контрольных диапазонах', async () => {
  for (const [limit, count, largest] of [
    [2, 1, 2], [10, 4, 7], [100, 25, 97],
    [1_000_000, 78_498, 999_983],
    [10_000_000, 664_579, 9_999_991],
    [50_000_000, 3_001_134, 49_999_991]
  ]) {
    const result = await compute(limit);
    assert.equal(result.type, 'result');
    assert.equal(result.count, count);
    assert.equal(result.largest, largest);
    assert.equal(result.progress.at(-1), 100);
    assert.ok(result.progress.every((value, i, arr) => i === 0 || value >= arr[i - 1]));
    assert.ok(result.elapsed >= 0);
  }
});

test('Воркер отклоняет некорректные входные данные', async () => {
  for (const limit of [0, -1, 1, 10.5, 50_000_001, NaN, '100']) {
    const result = await compute(limit);
    assert.equal(result.type, 'error');
  }
});

test('История: новые записи, возврат, восстановление и смена ветки', () => {
  const listeners = {};
  const entries = [{ state: null, hash: '' }];
  let cursor = 0;
  const storage = new Map();
  globalThis.location = { hash: '' };
  globalThis.window = { addEventListener: (name, fn) => { listeners[name] = fn; } };
  globalThis.sessionStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  globalThis.history = {
    get state() { return entries[cursor].state; },
    replaceState(state, title, hash) { entries[cursor] = { state, hash }; location.hash = hash; },
    pushState(state, title, hash) {
      entries.splice(cursor + 1);
      entries.push({ state, hash });
      cursor++;
      location.hash = hash;
    },
    back() { if (cursor > 0) { cursor--; location.hash = entries[cursor].hash; listeners.popstate(); } },
    forward() { if (cursor + 1 < entries.length) { cursor++; location.hash = entries[cursor].hash; listeners.popstate(); } }
  };
  let model;
  const router = new Router(state => { model = state; });
  assert.equal(model.route, 'history');
  assert.equal(entries.length, 1);
  router.navigate('canvas');
  router.navigate('worker');
  assert.equal(model.index, 2);
  router.back();
  assert.equal(model.route, 'canvas');
  assert.equal(model.operation, 'popstate');
  router.forward();
  assert.equal(model.route, 'worker');
  router.back();
  router.navigate('history');
  assert.equal(model.index, model.maxIndex);
  assert.equal(entries.length, 3);
  router.forward();
  assert.equal(model.route, 'history');
  router.clearLog();
  assert.equal(model.log.length, 0);
  router.back();
  const restored = new Router(state => { model = state; });
  assert.equal(model.route, 'canvas');
  assert.equal(model.maxIndex, 2);
  restored.forward();
  assert.equal(model.route, 'history');
});

test('Canvas: ограничения, отражение, пауза и остановка скрытой анимации', () => {
  const frames = new Map();
  let next = 0;
  globalThis.window = { devicePixelRatio: 3 };
  globalThis.document = { hidden: false, addEventListener() {} };
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.requestAnimationFrame = fn => { frames.set(++next, fn); return next; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  const ctx = new Proxy({}, { get: (target, key) => target[key] ?? (() => {}) });
  const events = {};
  const canvas = {
    width: 0, height: 0, getContext: () => ctx,
    getBoundingClientRect: () => ({ width: 400, height: 300, left: 0, top: 0 }),
    addEventListener: (name, fn) => { events[name] = fn; }
  };
  const sim = new ParticleCanvas(canvas);
  sim.setActive(true);
  assert.equal(canvas.width, 800);
  assert.equal(sim.particles.length, 120);
  assert.equal(frames.size, 1);
  events.click({ clientX: 100, clientY: 100 });
  assert.equal(sim.particles.length, 128);
  sim.setCount(1000);
  assert.equal(sim.particles.length, 500);
  sim.setCount(1);
  Object.assign(sim.particles[0], { x: 399, y: 150, vx: 90, vy: 0, radius: 3 });
  sim.update(.05);
  assert.equal(sim.particles[0].x, 397);
  assert.equal(sim.particles[0].vx, -90);
  sim.setPaused(true);
  assert.equal(frames.size, 0);
  sim.setCount(0);
  assert.equal(sim.particles.length, 0);
  sim.reset();
  assert.equal(sim.particles.length, 120);
  assert.equal(frames.size, 1);
  sim.setActive(false);
  assert.equal(frames.size, 0);
});

test('Клиент воркера: отмена, игнорирование устаревших сообщений и обработка ошибок', async () => {
  const { WorkerClient } = await import('../js/worker-client.js');
  const created = [];
  globalThis.Worker = class {
    constructor() { created.push(this); }
    terminate() { this.terminated = true; }
    postMessage(data) { this.task = data; }
  };
  globalThis.window = { Worker: globalThis.Worker };
  const events = [];
  const client = new WorkerClient({
    onProgress: data => events.push(data.value),
    onResult: data => events.push(data.count),
    onError: message => events.push(message),
    onCancel: () => events.push('Отмена')
  });
  client.start(100);
  assert.equal(created[0].task.limit, 100);
  created[0].onmessage({ data: { type: 'progress', value: 50 } });
  client.cancel();
  assert.equal(created[0].terminated, true);
  created[0].onmessage({ data: { type: 'result', count: 25 } });
  assert.deepEqual(events, [50, 'Отмена']);
  client.start(100);
  created[1].onmessage({ data: { type: 'result', count: 25 } });
  assert.equal(created[1].terminated, true);
  assert.equal(client.worker, null);
  assert.equal(events.at(-1), 25);
  client.start(100);
  created[2].onmessageerror();
  assert.equal(created[2].terminated, true);
  assert.match(events.at(-1), /сообщение/);
});
