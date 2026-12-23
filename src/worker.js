import { createEngine } from './index.js';
let engine;
self.onmessage = async ({ data: { id, op, frame, stream, variant } }) => {
  try {
    if (!['reset', 'hair', 'skin', 'probe'].includes(op)) throw Error('Unknown operation');
    const api = await (engine ??= createEngine({ variant }));
    const value = await api[op](frame, stream);
    const buffers =
      op === 'skin'
        ? [value.mask.pixels.buffer]
        : op === 'hair'
          ? [value.prior.buffer, value.refined.buffer]
          : op === 'probe'
            ? [value.prior.buffer, value.refit.buffer, value.covers.buffer, value.mixed.buffer]
            : [];
    self.postMessage({ id, value }, buffers);
  } catch (e) {
    self.postMessage({ id, message: e.message || 'Analysis failed.', retake: !!e.retake });
  }
};
