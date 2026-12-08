const MAX_PARTICLES = 500;
const COLORS = ['#7da9ff', '#7bdecf', '#b0a2ff', '#c0d4fc'];
const LINK_DISTANCE = 75;

export class ParticleCanvas {
  constructor(canvas, { count = 120, onStats = () => {}, onCount = () => {} } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) throw new Error('Canvas 2D недоступен в этом браузере.');
    this.particles = [];
    this.targetCount = count;
    this.speed = 1;
    this.connections = true;
    this.active = false;
    this.paused = false;
    this.width = 0;
    this.height = 0;
    this.frame = null;
    this.lastTime = null;
    this.fpsTime = 0;
    this.frames = 0;
    this.pointer = null;
    this.onStats = onStats;
    this.onCount = onCount;
    this.tick = this.tick.bind(this);

    canvas.addEventListener('pointermove', event => {
      this.pointer = this.position(event);
    });
    canvas.addEventListener('pointerleave', () => { this.pointer = null; });
    canvas.addEventListener('pointercancel', () => { this.pointer = null; });
    canvas.addEventListener('click', event => {
      const point = this.position(event);
      const add = Math.min(8, MAX_PARTICLES - this.particles.length);
      for (let i = 0; i < add; i++) this.particles.push(this.createParticle(point));
      this.targetCount = this.particles.length;
      this.onCount(this.targetCount);
      if (this.paused) this.draw();
    });

    // Размер буфера учитывает плотность пикселей, но ограничен для экономии памяти.
    this.resizeObserver = new ResizeObserver(() => {
      if (this.active) this.resize();
    });
    this.resizeObserver.observe(canvas);
    document.addEventListener('visibilitychange', () => this.syncAnimation());
  }

  position(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const oldWidth = this.width;
    const oldHeight = this.height;
    this.width = rect.width;
    this.height = rect.height;
    const bufferWidth = Math.round(this.width * dpr);
    const bufferHeight = Math.round(this.height * dpr);
    if (this.canvas.width !== bufferWidth || this.canvas.height !== bufferHeight) {
      this.canvas.width = bufferWidth;
      this.canvas.height = bufferHeight;
    }
    this.ctx.setTransform(bufferWidth / this.width, 0, 0, bufferHeight / this.height, 0, 0);
    if (oldWidth && oldHeight) {
      for (const particle of this.particles) {
        particle.x *= this.width / oldWidth;
        particle.y *= this.height / oldHeight;
      }
    }
    this.setCount(this.targetCount);
    this.draw();
  }

  createParticle(point) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = 18 + Math.random() * 47;
    return {
      x: Math.max(3, Math.min(this.width - 3, point ? point.x + (Math.random() - .5) * 22 : Math.random() * this.width)),
      y: Math.max(3, Math.min(this.height - 3, point ? point.y + (Math.random() - .5) * 22 : Math.random() * this.height)),
      vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
      radius: 1.5 + Math.random() * 1.8,
      color: COLORS[Math.floor(Math.random() * COLORS.length)]
    };
  }

  setCount(count) {
    this.targetCount = Math.max(0, Math.min(MAX_PARTICLES, Math.round(count)));
    if (!this.width || !this.height) return;
    while (this.particles.length < this.targetCount) this.particles.push(this.createParticle());
    this.particles.length = this.targetCount;
    this.onCount(this.targetCount);
    if (this.paused || !this.active) this.draw();
  }

  reset() {
    this.particles = [];
    this.speed = 1;
    this.connections = true;
    this.setCount(120);
    this.setPaused(false);
  }

  setActive(active) {
    this.active = active;
    if (active) this.resize();
    else this.pointer = null;
    this.syncAnimation();
  }

  setPaused(paused) {
    this.paused = paused;
    this.syncAnimation();
    if (paused) this.draw();
  }

  syncAnimation() {
    const shouldRun = this.active && !this.paused && !document.hidden;
    if (shouldRun && this.frame === null) {
      this.lastTime = null;
      this.fpsTime = 0;
      this.frames = 0;
      this.frame = requestAnimationFrame(this.tick);
    } else if (!shouldRun && this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
      this.lastTime = null;
      this.onStats(0, 0);
    }
  }

  tick(time) {
    const elapsed = this.lastTime === null ? 0 : time - this.lastTime;
    this.lastTime = time;
    // Ограничение шага предотвращает скачки при задержках и смене вкладки.
    const dt = Math.min(elapsed / 1000, .05);
    this.update(dt);
    this.draw();
    this.frames++;
    this.fpsTime += elapsed;
    if (this.fpsTime >= 500) {
      this.onStats(Math.round(this.frames * 1000 / this.fpsTime), this.fpsTime / this.frames);
      this.frames = 0;
      this.fpsTime = 0;
    }
    this.frame = requestAnimationFrame(this.tick);
  }

  update(dt) {
    for (const particle of this.particles) {
      particle.x += particle.vx * dt * this.speed;
      particle.y += particle.vy * dt * this.speed;
      if (this.pointer) {
        const dx = particle.x - this.pointer.x;
        const dy = particle.y - this.pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance > 0 && distance < 100) {
          const force = (100 - distance) * dt * 2.6;
          particle.x += dx / distance * force;
          particle.y += dy / distance * force;
        }
      }
      const r = particle.radius;
      if (particle.x < r) { particle.x = r; particle.vx = Math.abs(particle.vx); }
      if (particle.x > this.width - r) { particle.x = this.width - r; particle.vx = -Math.abs(particle.vx); }
      if (particle.y < r) { particle.y = r; particle.vy = Math.abs(particle.vy); }
      if (particle.y > this.height - r) { particle.y = this.height - r; particle.vy = -Math.abs(particle.vy); }
    }
  }

  draw() {
    const { ctx, width, height, particles } = this;
    if (!width || !height) return;
    ctx.fillStyle = '#111b31';
    ctx.fillRect(0, 0, width, height);

    if (this.connections) this.drawConnections();
    for (const particle of particles) {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      ctx.fillStyle = particle.color;
      ctx.fill();
    }
    if (this.pointer) {
      ctx.beginPath();
      ctx.arc(this.pointer.x, this.pointer.y, 55, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120,170,255,0.15)';
      ctx.stroke();
    }
  }

  drawConnections() {
    // Пространственная сетка уменьшает число сравнений далёких частиц.
    const grid = new Map();
    const { ctx, particles } = this;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const key = Math.floor(p.x / LINK_DISTANCE) + ':' + Math.floor(p.y / LINK_DISTANCE);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(i);
    }
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(128,166,239,0.18)';
    ctx.lineWidth = .7;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const gx = Math.floor(p.x / LINK_DISTANCE);
      const gy = Math.floor(p.y / LINK_DISTANCE);
      let links = 0;
      for (let x = -1; x <= 1 && links < 5; x++) {
        for (let y = -1; y <= 1 && links < 5; y++) {
          const nearby = grid.get((gx + x) + ':' + (gy + y)) || [];
          for (const j of nearby) {
            if (j <= i) continue;
            const q = particles[j];
            const dx = p.x - q.x;
            const dy = p.y - q.y;
            if (dx * dx + dy * dy < LINK_DISTANCE * LINK_DISTANCE) {
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(q.x, q.y);
              if (++links >= 5) break;
            }
          }
        }
      }
    }
    ctx.stroke();
  }
}
