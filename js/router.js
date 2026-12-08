const ROUTES = ['history', 'canvas', 'worker'];
const STORAGE_KEY = 'browser-api-lab-history';

function routeFromHash() {
  const route = location.hash.slice(2);
  return ROUTES.includes(route) && location.hash.startsWith('#/') ? route : 'history';
}

function readStoredHistory() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

export class Router {
  constructor(onChange) {
    this.onChange = onChange;
    this.route = routeFromHash();
    const previous = history.state?.lab;
    this.session = previous?.session || String(Date.now()) + Math.random();
    this.index = Number.isInteger(previous?.index) ? previous.index : 0;
    const stored = readStoredHistory();
    this.maxIndex = stored.session === this.session && Number.isInteger(stored.maxIndex)
      ? Math.max(this.index, stored.maxIndex) : this.index;
    this.log = [];

    // Начальная запись получает состояние без добавления лишнего шага в историю.
    history.replaceState(this.state(), '', '#/' + this.route);
    this.save();
    window.addEventListener('popstate', () => this.restore());
    this.emit('replaceState');
  }

  state() {
    return { lab: { session: this.session, index: this.index, route: this.route } };
  }

  save() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        session: this.session, maxIndex: this.maxIndex
      }));
    } catch {
      // При запрете хранилища навигация продолжает работать в памяти.
    }
  }

  navigate(route) {
    if (!ROUTES.includes(route) || route === this.route) return;
    this.route = route;
    this.index += 1;
    // Новый переход после возврата удаляет будущую ветку истории.
    this.maxIndex = this.index;
    history.pushState(this.state(), '', '#/' + route);
    this.save();
    this.emit('pushState');
  }

  restore() {
    this.route = routeFromHash();
    const entry = history.state?.lab;
    if (entry?.session === this.session && Number.isInteger(entry.index)) {
      this.index = entry.index;
      this.maxIndex = Math.max(this.maxIndex, this.index);
    } else {
      // Ручное изменение фрагмента адреса может создать запись без состояния.
      this.index += 1;
      this.maxIndex = this.index;
      history.replaceState(this.state(), '', '#/' + this.route);
    }
    this.save();
    this.emit('popstate');
  }

  back() {
    if (this.index > 0) history.back();
  }

  forward() {
    if (this.index < this.maxIndex) history.forward();
  }

  clearLog() {
    this.log = [];
    this.notify();
  }

  emit(operation) {
    this.operation = operation;
    this.log.unshift({ time: new Date().toLocaleTimeString('ru-RU'), operation, route: this.route });
    this.log.length = Math.min(this.log.length, 50);
    this.notify();
  }

  notify() {
    this.onChange({
      route: this.route, index: this.index, maxIndex: this.maxIndex,
      operation: this.operation, log: this.log
    });
  }
}
