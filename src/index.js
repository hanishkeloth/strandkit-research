import { loadModels } from './models.js';
import { analyzeSkin, skinTrack } from './skin.js';
import { validEyes } from './correction.js';
import { buildProbe } from './probes.js';
import { scanSkin } from './skin-loop.js';

const localAssets = new URL('../assets/', import.meta.url);
function check(frame) {
  const { width, height, data } = frame;
  if (
    ![width, height].every((x) => Number.isInteger(x) && x >= 240 && x <= 768) ||
    !(data instanceof Uint8ClampedArray || data instanceof Uint8Array) ||
    data.length !== 4 * width * height
  )
    throw TypeError('Expected a 240-768 px RGBA image.');
}
function retake(message) {
  throw Object.assign(Error(message), { retake: true });
}

// For Node supply readFile from node:fs/promises. The browser default
// resolves every weight relative to this module, without a remote fallback.
export async function createEngine({ assets = localAssets, read, variant = 'historical' } = {}) {
  const runners = new Map();
  function weight(name) {
    if (name === 'historical') return;
    if (!['refit', 'covers', 'mixed'].includes(name)) throw RangeError('Unknown hair checkpoint.');
    return new URL('../research/pairs/6217-' + name + '/correction.tflite', assets);
  }
  const models = await loadModels(assets, read, ['face'], weight(variant));
  runners.set(variant, models);
  async function runner(name) {
    if (!runners.has(name)) runners.set(name, await loadModels(assets, read, ['correction'], weight(name)));
    return runners.get(name);
  }
  async function checkFace(frame) {
    const face = await models.locate(frame);
    if (!face || face.score < 0.65 || !validEyes(frame, face.points))
      retake('Center one face and keep both eyes visible.');
    if (face.multiple || (await models.multipleFaces(frame))) retake('Keep just one person in view.');
    return face;
  }
  const track = skinTrack(() => performance.now());
  let closed = false,
    queue = Promise.resolve();
  const enqueue = (work) => {
    if (closed) return Promise.reject(Error('Engine closed.'));
    const p = queue.then(work);
    queue = p.catch(() => {});
    return p;
  };
  return {
    skin(frame, stream) {
      return enqueue(async () => {
        check(frame);
        const live = stream !== undefined;
        try {
          return await analyzeSkin(models, frame, live ? track : null, stream);
        } catch (e) {
          track.clear();
          throw e;
        } finally {
          models.forgetSkinPixels();
          if (!live) track.clear();
        }
      });
    },
    hair(frame) {
      return enqueue(async () => {
        check(frame);
        track.clear();
        try {
          const face = await checkFace(frame);
          const prior = await models.hair(frame);
          const refined = await models.correct(frame, prior.slice(), face.points);
          return { width: 512, height: 512, prior, refined };
        } finally {
          models.forgetSkinPixels();
        }
      });
    },
    // This comparison uses clean eye coordinates and the same base mask for all three checkpoints.
    probe(frame, condition = 'dark') {
      return enqueue(async () => {
        check(frame);
        track.clear();
        const probe = buildProbe(condition);
        const image = probe.apply(frame);
        try {
          const face = await checkFace(frame);
          const prior = await models.hair(image);
          const result = { prior };
          for (const name of ['refit', 'covers', 'mixed']) {
            const engine = await runner(name);
            result[name] = await engine.correct(image, prior.slice(), face.points);
          }
          const scores = Object.fromEntries(Object.entries(result).map(([k, v]) => [k, probe.fraction(v)]));
          return { width: 512, height: 512, ...result, scores };
        } finally {
          for (const r of runners.values()) r.forgetSkinPixels();
        }
      });
    },
    reset() {
      return enqueue(() => {
        track.clear();
        models.forgetSkinPixels();
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      await queue;
      track.clear();
      for (const r of runners.values()) {
        r.forgetSkinPixels();
        r.dispose();
      }
      runners.clear();
    },
  };
}

// In browsers the worker owns the CPU runtime. Closing it releases all
// model state immediately. A caller retains ownership of the camera.
export function createBrowserClient({ variant = 'historical' } = {}) {
  if (!['historical', 'refit', 'covers', 'mixed'].includes(variant))
    throw RangeError('Unknown hair checkpoint.');
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  let id = 0,
    session = 0,
    closed = false,
    stopCurrent;
  const pending = new Map();
  function terminate(message = 'Client closed.') {
    if (closed) return;
    closed = true;
    stopCurrent?.();
    worker.terminate();
    for (const { reject } of pending.values()) reject(Error(message));
    pending.clear();
  }
  worker.onerror = () => terminate('The local model worker could not start.');
  worker.onmessageerror = () => terminate('The local model worker failed.');
  worker.onmessage = ({ data: { id, value, message, retake } }) => {
    const task = pending.get(id);
    if (!task) return;
    pending.delete(id);
    if (message) task.reject(Object.assign(Error(message), { retake }));
    else task.resolve(value);
  };
  function invoke(op, frame, stream) {
    if (closed) return Promise.reject(Error('Client closed.'));
    if (frame) check(frame);
    return new Promise((resolve, reject) => {
      const key = ++id;
      pending.set(key, { resolve, reject });
      try {
        const pixels = frame
          ? { width: frame.width, height: frame.height, data: new Uint8ClampedArray(frame.data) }
          : null;
        worker.postMessage(
          { id: key, op, frame: pixels, stream, variant },
          pixels ? [pixels.data.buffer] : [],
        );
      } catch (e) {
        pending.delete(key);
        reject(e);
      }
    });
  }
  return {
    skin: (frame) => invoke('skin', frame),
    hair: (frame) => invoke('hair', frame),
    probe: (frame, condition) => invoke('probe', frame, condition),
    startSkin(video, canvas, { onReading, onError, mirror = true, maxFPS = 12 } = {}) {
      if (closed) throw Error('Client closed.');
      if (typeof onReading !== 'function' || !Number.isFinite(maxFPS) || maxFPS <= 0 || maxFPS > 12)
        throw TypeError('Supply onReading and a cadence in (0,12].');
      if (stopCurrent) throw Error('Stop the current scan first.');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error('A 2D canvas is required.');
      const key = ++session;
      const stop = scanSkin(
        video,
        ctx,
        { mirror, maxFPS, onReading, onError },
        (frame, epoch) => invoke('skin', frame, key + '/' + epoch),
        () => {
          stopCurrent = undefined;
          if (!closed) void invoke('reset').catch(() => {});
        },
      );
      stopCurrent = stop;
      return stop;
    },
    close: () => terminate(),
  };
}
