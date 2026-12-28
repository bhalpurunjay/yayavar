// Prepares pictures off the main thread, so changing them never freezes the view.
import { prepareImage } from './prepare.js';

export function createPreparer() {
  let worker = null;
  let broken = typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function';
  let idle = 0;
  let seq = 0;
  const jobs = new Map();

  function retire() {
    worker?.terminate();
    worker = null;
  }

  function spawn() {
    const next = new Worker(new URL('./prepare.worker.js', import.meta.url), { type: 'module' });
    next.onmessage = ({ data }) => {
      const job = jobs.get(data.id);
      if (!job) return;
      jobs.delete(data.id);
      if (data.result) job.resolve(data.result);
      else job.reject(new Error(data.error));
      if (!jobs.size) idle = setTimeout(retire, 30000);
    };
    // module workers unavailable or blocked: finish the work here instead
    next.onerror = (event) => {
      event.preventDefault();
      broken = true;
      retire();
      for (const job of jobs.values()) prepareImage(job.blob, job.view).then(job.resolve, job.reject);
      jobs.clear();
    };
    return next;
  }

  return {
    run(blob, view) {
      clearTimeout(idle);
      if (!broken && !worker) {
        try {
          worker = spawn();
        } catch (error) {
          console.warn(error);
          broken = true;
        }
      }
      if (broken) return prepareImage(blob, view);
      return new Promise((resolve, reject) => {
        const id = ++seq;
        jobs.set(id, { blob, view, resolve, reject });
        worker.postMessage({ id, blob, view });
      });
    },
  };
}
