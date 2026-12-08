export class WorkerClient {
  constructor({ onProgress, onResult, onError, onCancel }) {
    this.worker = null;
    this.onProgress = onProgress;
    this.onResult = onResult;
    this.onError = onError;
    this.onCancel = onCancel;
  }

  start(limit) {
    if (this.worker) return;
    if (!Number.isSafeInteger(limit) || limit < 2 || limit > 50_000_000) {
      this.onError('Введите целое число от 2 до 50 000 000.');
      return;
    }
    try {
      if (!('Worker' in window)) throw new Error('Браузер не поддерживает Web Workers.');
      const worker = new Worker(new URL('./workers/computation.worker.js', import.meta.url));
      this.worker = worker;
      worker.onmessage = ({ data }) => {
        // Игнорируем сообщения завершённого или отменённого экземпляра.
        if (this.worker !== worker) return;
        if (data.type === 'progress') this.onProgress(data);
        if (data.type === 'result') {
          this.dispose();
          this.onResult(data);
        }
        if (data.type === 'error') {
          this.dispose();
          this.onError(data.message);
        }
      };
      worker.onerror = event => {
        if (this.worker !== worker) return;
        event.preventDefault();
        this.dispose();
        this.onError('Не удалось выполнить вычисления. Запустите проект через локальный HTTP-сервер.');
      };
      worker.onmessageerror = () => {
        if (this.worker !== worker) return;
        this.dispose();
        this.onError('Не удалось прочитать сообщение от веб-воркера.');
      };
      worker.postMessage({ type: 'compute', limit });
    } catch (error) {
      this.dispose();
      this.onError(error.message);
    }
  }

  cancel() {
    if (!this.worker) return;
    this.dispose();
    this.onCancel();
  }

  dispose() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
  }
}
