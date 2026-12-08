const MAX_LIMIT = 50_000_000;

// Воркер получает задачу, выполняет вычисление и возвращает только компактный результат.
self.onmessage = ({ data }) => {
  if (data?.type !== 'compute') return;
  const { limit } = data;
  try {
    if (!Number.isSafeInteger(limit) || limit < 2 || limit > MAX_LIMIT) {
      throw new Error('Введите целое число от 2 до 50 000 000.');
    }
    const started = performance.now();
    const composite = new Uint8Array(limit + 1);
    const root = Math.floor(Math.sqrt(limit));
    let lastProgress = -1;
    const progress = (value, stage) => {
      const rounded = Math.floor(value);
      if (rounded === lastProgress) return;
      lastProgress = rounded;
      self.postMessage({ type: 'progress', value: rounded, stage });
    };

    // Первый этап: отмечаем составные числа решетом Эратосфена.
    progress(0, 'Подготовка решета');
    for (let p = 2; p <= root; p++) {
      if (!composite[p]) {
        for (let multiple = p * p; multiple <= limit; multiple += p) {
          composite[multiple] = 1;
        }
      }
      progress(45 * p / Math.max(root, 2), 'Поиск составных чисел');
    }

    // Второй этап: подсчёт простых чисел без передачи массивов в основной поток.
    let count = 0;
    let largest = 0;
    const sample = [];
    const step = Math.max(1, Math.floor(limit / 55));
    for (let n = 2; n <= limit; n++) {
      if (!composite[n]) {
        count++;
        largest = n;
        if (sample.length < 24) sample.push(n);
      }
      if (n % step === 0) progress(45 + 55 * n / limit, 'Подсчёт простых чисел');
    }
    progress(100, 'Готово');
    self.postMessage({
      type: 'result', limit, count, largest, sample,
      elapsed: performance.now() - started
    });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message || 'Неизвестная ошибка вычислений.' });
  }
};
