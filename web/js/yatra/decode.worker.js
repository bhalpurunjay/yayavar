// Decodes elevation tiles off the main thread so loading stays smooth.
import { decodePng, shrink } from './decode.js';

self.onmessage = async ({ data: { id, buffer, size } }) => {
  try {
    const data = await decodePng(buffer);
    if (!data) {
      self.postMessage({ id, unsupported: true, buffer }, { transfer: [buffer] });
      return;
    }
    const out = shrink(data, size);
    self.postMessage({ id, data: out }, { transfer: [out.buffer] });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
