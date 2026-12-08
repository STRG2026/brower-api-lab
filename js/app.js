import { Router } from './router.js';
import { ParticleCanvas } from './canvas.js';
import { WorkerClient } from './worker-client.js';

const $ = id => document.getElementById(id);
const format = value => value.toLocaleString('ru-RU');
const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let mainCanvas;
let demoCanvas;
let activeRoute;
const countChanged = count => {
  $('count').value = count;
  $('count-value').textContent = format(count);
  $('particle-stat').textContent = format(count) + ' объектов';
};

try {
  mainCanvas = new ParticleCanvas($('particle-canvas'), {
    count: 120,
    onCount: countChanged,
    onStats: (fps, ms) => {
      $('fps').textContent = fps || '—';
      $('frame-time').textContent = ms ? ms.toFixed(1).replace('.', ',') : '—';
    }
  });
  demoCanvas = new ParticleCanvas($('worker-canvas'), {
    count: 45,
    onStats: fps => { $('worker-fps').textContent = fps || '—'; }
  });
  if (prefersReducedMotion) {
    mainCanvas.setPaused(true);
    demoCanvas.setPaused(true);
  }
} catch (error) {
  $('canvas-message').textContent = error.message;
  $('canvas-state').textContent = 'Canvas недоступен';
  $('demo-pause').disabled = true;
  for (const id of ['count', 'speed', 'connections', 'pause', 'reset', 'clear-canvas']) {
    $(id).disabled = true;
  }
}

function updateCanvasControls() {
  if (!mainCanvas) return;
  $('pause').textContent = mainCanvas.paused ? 'Продолжить' : 'Пауза';
  $('canvas-state').textContent = mainCanvas.paused ? 'На паузе' : 'Анимация активна';
  $('canvas-state').classList.toggle('neutral', mainCanvas.paused);
  $('speed').value = mainCanvas.speed;
  $('speed-value').textContent = mainCanvas.speed.toFixed(1).replace('.', ',') + '×';
  $('connections').checked = mainCanvas.connections;
  countChanged(mainCanvas.targetCount);
}

$('count').addEventListener('input', event => {
  mainCanvas?.setCount(Number(event.target.value));
  $('canvas-message').textContent = 'Количество объектов изменено.';
});
$('speed').addEventListener('input', event => {
  if (!mainCanvas) return;
  mainCanvas.speed = Number(event.target.value);
  updateCanvasControls();
});
$('connections').addEventListener('change', event => {
  if (!mainCanvas) return;
  mainCanvas.connections = event.target.checked;
  if (mainCanvas.paused) mainCanvas.draw();
});
$('pause').addEventListener('click', () => {
  if (!mainCanvas) return;
  mainCanvas.setPaused(!mainCanvas.paused);
  updateCanvasControls();
  $('canvas-message').textContent = mainCanvas.paused ? 'Анимация приостановлена.' : 'Анимация возобновлена.';
});
$('reset').addEventListener('click', () => {
  mainCanvas?.reset();
  updateCanvasControls();
  $('canvas-message').textContent = 'Настройки восстановлены.';
});
$('clear-canvas').addEventListener('click', () => {
  mainCanvas?.setCount(0);
  $('canvas-message').textContent = 'Холст очищен. Добавьте частицы с помощью ползунка или клика.';
});
updateCanvasControls();

function updateDemoButton() {
  if (demoCanvas) $('demo-pause').textContent = demoCanvas.paused ? 'Продолжить анимацию' : 'Пауза анимации';
}
$('demo-pause').addEventListener('click', () => {
  if (!demoCanvas) return;
  demoCanvas.setPaused(!demoCanvas.paused);
  updateDemoButton();
});
updateDemoButton();

function renderRoute(state) {
  if (activeRoute !== state.route) {
    for (const section of document.querySelectorAll('.page')) {
      section.hidden = section.id !== 'page-' + state.route;
    }
    for (const link of document.querySelectorAll('nav [data-route]')) {
      if (link.dataset.route === state.route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    // Скрытые холсты не используют отдельные циклы отрисовки.
    mainCanvas?.setActive(state.route === 'canvas');
    demoCanvas?.setActive(state.route === 'worker');
    if (activeRoute) window.scrollTo(0, 0);
    activeRoute = state.route;
    const title = document.querySelector('#page-' + state.route + ' h1').textContent;
    document.title = title + ' — Browser API Lab';
  }
  $('route-display').textContent = '#/' + state.route;
  $('current-route').textContent = '#/' + state.route;
  $('history-position').textContent = (state.index + 1) + ' / ' + (state.maxIndex + 1);
  $('last-operation').textContent = state.operation;
  $('back').disabled = state.index === 0;
  $('forward').disabled = state.index === state.maxIndex;

  const rows = state.log.map(entry => {
    const row = document.createElement('tr');
    for (const value of [entry.time, entry.operation, '#/' + entry.route]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });
  $('history-log').replaceChildren(...rows);
  $('empty-log').hidden = rows.length > 0;
}

const router = new Router(renderRoute);
document.addEventListener('click', event => {
  const link = event.target.closest('a[data-route]');
  if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  router.navigate(link.dataset.route);
});
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  $('main').focus();
});
$('back').addEventListener('click', () => router.back());
$('forward').addEventListener('click', () => router.forward());
$('clear-log').addEventListener('click', () => router.clearLog());

function setWorkerState(label, style, message, messageStyle = '') {
  $('worker-state').textContent = label;
  $('worker-state').className = 'pill ' + style;
  $('worker-message').textContent = message;
  $('worker-message').className = 'message ' + messageStyle;
}

function setBusy(busy) {
  $('run-worker').disabled = busy;
  $('cancel-worker').disabled = !busy;
  $('limit').disabled = busy;
  document.querySelectorAll('[data-limit]').forEach(button => { button.disabled = busy; });
}

function setProgress(value) {
  $('progress').value = value;
  $('progress-value').textContent = value + '%';
}

function clearResults() {
  for (const id of ['prime-count', 'largest-prime', 'elapsed']) $(id).textContent = '—';
  $('prime-sample').textContent = 'Результат появится после завершения вычислений.';
}

const client = new WorkerClient({
  onProgress: ({ value, stage }) => {
    setProgress(value);
    setWorkerState('Выполняется', 'busy', stage + '…');
  },
  onResult: result => {
    setBusy(false);
    setProgress(100);
    $('prime-count').textContent = format(result.count);
    $('largest-prime').textContent = format(result.largest);
    $('elapsed').textContent = result.elapsed.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мс';
    $('prime-sample').textContent = result.sample.join(', ');
    setWorkerState('Завершено', '', 'Успешно! Диапазон от 2 до ' + format(result.limit) + ' обработан.', 'success');
  },
  onError: message => {
    setBusy(false);
    setProgress(0);
    setWorkerState('Ошибка', 'error', message, 'error');
  },
  onCancel: () => {
    setBusy(false);
    setWorkerState('Отменено', 'neutral', 'Вычисления остановлены. Можно запустить новую задачу.');
  }
});

$('compute-form').addEventListener('submit', event => {
  event.preventDefault();
  if (client.worker) return;
  const input = $('limit');
  const limit = input.valueAsNumber;
  clearResults();
  setProgress(0);
  if (!Number.isSafeInteger(limit) || limit < 2 || limit > 50_000_000) {
    input.setAttribute('aria-invalid', 'true');
    setWorkerState('Ошибка', 'error', 'Введите целое число от 2 до 50 000 000.', 'error');
    input.focus();
    return;
  }
  input.removeAttribute('aria-invalid');
  setBusy(true);
  setWorkerState('Выполняется', 'busy', 'Веб-воркер запущен.');
  client.start(limit);
});

$('cancel-worker').addEventListener('click', () => client.cancel());
$('limit').addEventListener('input', () => $('limit').removeAttribute('aria-invalid'));
document.querySelectorAll('[data-limit]').forEach(button => {
  button.addEventListener('click', () => {
    $('limit').value = button.dataset.limit;
    $('limit').removeAttribute('aria-invalid');
  });
});

// При выходе со страницы освобождаем ресурсы фонового вычисления.
window.addEventListener('pagehide', () => {
  if (client.worker) client.cancel();
});
