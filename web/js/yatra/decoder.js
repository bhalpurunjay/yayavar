// A small pool of decode workers with a main-thread fallback; workers are released when idle.
import { decodePng, shrink } from './decode.js';

/** Last resort (older Safari, or unusual PNG layouts): decode through a 2D canvas. */
function canvasDecoder() {
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(256, 256)
    : Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const image = (blob) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('tile decode failed')); };
    img.src = url;
  });
  return async (buffer) => {
    const source = await image(new Blob([buffer], { type: 'image/png' }));
    g.globalCompositeOperation = 'copy';
    g.drawImage(source, 0, 0);
    const { data } = g.getImageData(0, 0, 256, 256);
    const out = new Float32Array(65536);
    for (let i = 0, k = 0; i < 65536; i++, k += 4) out[i] = data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768;
    return out;
  };
}

export function createDecoder() {
  const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  const jobs = new Map();
  let workers = [];
  let broken = typeof Worker !== 'function' || typeof DecompressionStream !== 'function';
  let fallback = null, next = 0, idleTimer = 0, seq = 0;

  const local = async (buffer, outSize) => {
    let data = typeof DecompressionStream === 'function' ? await decodePng(buffer) : null;
    if (!data) {
      fallback ||= canvasDecoder();
      data = await fallback(buffer);
    }
    return shrink(data, outSize);
  };

  function release() {
    for (const w of workers) w.terminate();
    workers = [];
  }

  function spawn() {
    const worker = new Worker(new URL('./decode.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: reply }) => {
      const job = jobs.get(reply.id);
      if (!job) return;
      jobs.delete(reply.id);
      if (reply.data) job.resolve(reply.data);
      else if (reply.unsupported) local(reply.buffer, job.size).then(job.resolve, job.reject);
      else job.reject(new Error(reply.error));
      if (!jobs.size) idleTimer = setTimeout(release, 5000);
    };
    // Module workers unavailable or blocked: finish everything here instead.
    worker.onerror = (event) => {
      event.preventDefault();
      broken = true;
      release();
      for (const job of jobs.values()) local(job.copy, job.size).then(job.resolve, job.reject);
      jobs.clear();
    };
    return worker;
  }

  return {
    decode(buffer, outSize) {
      clearTimeout(idleTimer);
      if (!broken && !workers.length) {
        try {
          workers = Array.from({ length: size }, spawn);
        } catch (error) {
          console.warn(error);
          broken = true;
        }
      }
      if (broken) return local(buffer, outSize);
      return new Promise((resolve, reject) => {
        const id = ++seq;
        jobs.set(id, { resolve, reject, size: outSize, copy: buffer });
        workers[next++ % workers.length].postMessage({ id, buffer, size: outSize });
      });
    },
    release,
  };
}
