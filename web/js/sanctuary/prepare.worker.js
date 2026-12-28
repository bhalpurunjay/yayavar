import { prepareImage } from './prepare.js';

self.onmessage = async ({ data: { id, blob, view } }) => {
  try {
    const result = await prepareImage(blob, view);
    if (result.bitmap.transferToImageBitmap) result.bitmap = result.bitmap.transferToImageBitmap();
    self.postMessage({ id, result }, { transfer: [result.bitmap, result.sky.data.buffer] });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) });
  }
};
