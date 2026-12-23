// Input and output layouts match the TFLite files in assets/sha256.json.
// All models run on single-threaded XNNPACK. All tensor views stay local.
import { decodeFaces, cropFace, refine, sideWindows } from './pose.js';
import { guideInputs, validEyes, recover, crownEvidence } from './correction.js';
import {
  additionalFace,
  checkUpperBox,
  rejectChinArtifact,
  rejectShoulderArtifact,
  rejectWeakDetail,
} from './periphery.js';
import { makeReader } from './reader.js';
import { boxes, multipleFaces, overviewInput } from './overview.js';

const specs = {
  hair: { file: 'hair_segmenter.tflite', size: 512, channels: 4 },
  correction: { file: 'correction.tflite', size: 96, channels: 8 },
  person: { file: 'selfie_multiclass.tflite', size: 256, channels: 3 },
  face: { file: 'blaze_face_short_range.tflite', size: 128, channels: 3 },
  mesh: { file: 'face_landmarks_single_frame.tflite', size: 256, channels: 3 },
  overview: { file: 'yunet.tflite', size: 512, channels: 3 },
};

async function modelBytes(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Could not load ' + url.pathname + ' (' + response.status + ').');
  return new Uint8Array(await response.arrayBuffer());
}

export async function loadModels(base, read = modelBytes, eager = ['hair', 'face'], correctionURL) {
  const runtime = await import(/* @vite-ignore */ new URL('wasm/litert.js', base).href);
  const boot =
    runtime.getGlobalLiteRtPromise() ??
    runtime.loadLiteRt(new URL('wasm/litert_wasm_compat_internal.js', base).href);
  await boot;

  const models = {};
  const input = {};
  const dispose = () => Object.values(models).forEach((model) => model.delete());
  async function compile(key) {
    const spec = specs[key];
    const bytes = await read(
      key === 'correction' && correctionURL ? correctionURL : new URL(spec.file, base),
    );
    const model = await runtime.loadAndCompile(new Uint8Array(bytes), {
      accelerator: 'wasm',
      cpuOptions: { numThreads: 1 },
    });
    if (
      model.getInputDetails()[0].shape.join() !== [1, spec.rows ?? spec.size, spec.size, spec.channels].join()
    ) {
      model.delete();
      throw Error('Wrong input shape for ' + spec.file);
    }
    models[key] = model;
    input[key] = new Float32Array((spec.rows ?? spec.size) * spec.size * spec.channels);
  }
  try {
    for (const name of eager) await compile(name);
  } catch (error) {
    dispose();
    throw error;
  }

  async function run(type, frame, decode, face) {
    if (!models[type]) await compile(type);
    const { size, channels } = specs[type];
    const floats = input[type];
    if (typeof face === 'function') face(frame, floats);
    else if (face) cropFace(frame, face, floats);
    else sample(frame, size, channels, floats);
    const tensor = new runtime.Tensor(floats, [1, specs[type].rows ?? size, size, channels]);
    let outputs;
    try {
      outputs = await models[type].run(tensor);
      return decode(outputs.map((t) => t.toTypedArray()));
    } finally {
      tensor.delete();
      outputs?.forEach((t) => t.delete());
    }
  }

  const locate = async (frame, scanSmall = true) => {
    let primary = await run('face', frame, (outputs) =>
      decodeFaces(outputs, frame.width, frame.height, scanSmall),
    );
    if (!scanSmall) return primary;
    let recheckUpper = false;
    if (primary?.upperCandidate) {
      recheckUpper = await checkUpperBox(frame, primary, (region, flip) =>
        run(
          'mesh',
          frame,
          ([mesh, out]) => (mesh.length === 478 * 3 ? out[0] : NaN),
          (source, data) => cropFace(source, { region }, data, flip),
        ),
      );
      if (recheckUpper)
        primary = { ...primary, multiple: false, secondary: undefined, motionCheck: undefined };
    }
    if (primary?.window) {
      const { edge } = primary.window;
      const found = await run(
        'face',
        frame,
        (outputs) => decodeFaces(outputs, edge, edge),
        (f, t) => sample(f, 128, 3, t, primary.window),
      );
      if (
        found?.score >= 0.78 &&
        Math.hypot(found.region.x - edge / 2, found.region.y - edge / 2) < edge * 0.27
      ) {
        const presence = (region, flip = false) =>
          run(
            'mesh',
            frame,
            ([mesh, out]) => (mesh.length === 478 * 3 ? out[0] : NaN),
            (source, data) => cropFace(source, { region }, data, flip),
          );
        if (
          !(await rejectChinArtifact(primary, found, presence)) &&
          !(await rejectShoulderArtifact(primary, found, presence)) &&
          !(await rejectWeakDetail(primary, found, presence))
        ) {
          return { ...primary, multiple: true };
        }
      }
    }
    for (const window of sideWindows(frame, primary)) {
      const { edge } = window;
      const local = await run(
        'face',
        frame,
        (outputs) => decodeFaces(outputs, edge, edge),
        (f, t) => sample(f, 128, 3, t, window),
      );
      if (!local || local.score < 0.8) continue;
      const { x, y, a, b } = local.region;
      const radius = (Math.hypot(a, b) * 128) / 1.5;
      if (Math.min(x, y, edge - x, edge - y) >= radius * 0.65)
        return { ...primary, multiple: true, sideProbe: true };
    }
    const scan = (area) =>
      run(
        'face',
        frame,
        (outputs) => decodeFaces(outputs, area.edge, area.edge),
        (source, tensor) => sample(source, 128, 3, tensor, area),
      );
    const inspect = (focus, fixed) =>
      additionalFace(
        frame,
        primary,
        scan,
        (region, eyes = false) =>
          run(
            'mesh',
            frame,
            (output) =>
              eyes
                ? { score: output[1]?.[0], points: refine(output, frame, { region }).points }
                : output[1]?.[0],
            { region },
          ),
        focus,
        fixed,
      );
    if (await inspect()) return { ...primary, multiple: true, tiled: true };
    if (!primary?.secondary) return primary;
    // The mesh presence tensor is a logit. Refuse to overrule strong
    // evidence at the original scale or disagreement on either probe.
    const { region } = primary.secondary;
    const present = ([mesh, presence]) => (mesh.length === 478 * 3 ? presence[0] : NaN);
    const original = await run('mesh', frame, present, primary.secondary);
    if (!Number.isFinite(original) || original >= 2) return primary;
    const flipped = await run('mesh', frame, present, (f, t) => cropFace(f, primary.secondary, t, true));
    if (!Number.isFinite(flipped) || flipped >= -4.5) return primary;
    const wide = await run('mesh', frame, present, {
      region: { ...region, a: region.a * 1.25, b: region.b * 1.25 },
    });
    if (Number.isFinite(wide) && wide < -4.5) return { ...primary, multiple: false };
    return primary;
  };

  let kernels;
  return {
    locate,
    forgetSkinPixels() {
      for (const key of ['face', 'mesh', 'person', 'overview', 'hair', 'correction']) input[key]?.fill(0);
    },
    async skin(frame, points, plane) {
      kernels ??= makeReader(await read(new URL('skin.wasm', base)));
      return kernels(frame, plane, points);
    },
    async multipleFaces(frame) {
      try {
        return await multipleFaces(frame, (window) =>
          run(
            'overview',
            frame,
            ([rows]) => boxes(frame, rows, window),
            (source, tensor) => overviewInput(source, tensor, window),
          ),
        );
      } finally {
        input.overview?.fill(0);
      }
    },
    person(frame, detailed = false) {
      return run('person', frame, ([logits]) => {
        if (logits.length !== 256 * 256 * 6) throw Error('Unexpected person mask dimensions.');
        const hair = new Float32Array(256 * 256);
        const parts =
          detailed && detailed !== 'face'
            ? {
                background: new Float32Array(hair.length),
                skin: new Float32Array(hair.length),
                clothes: new Float32Array(hair.length),
                accessory: new Float32Array(hair.length),
                hair,
              }
            : null;
        for (let i = 0; i < hair.length; i++) {
          const k = 6 * i;
          const max = Math.max(
            logits[k],
            logits[k + 1],
            logits[k + 2],
            logits[k + 3],
            logits[k + 4],
            logits[k + 5],
          );
          const background = Math.exp(logits[k] - max);
          const strand = Math.exp(logits[k + 1] - max);
          const body = Math.exp(logits[k + 2] - max);
          const face = Math.exp(logits[k + 3] - max);
          const clothes = Math.exp(logits[k + 4] - max);
          const accessory = Math.exp(logits[k + 5] - max);
          const sum = background + strand + body + face + clothes + accessory;
          hair[i] = (detailed === 'face' ? face : strand) / sum;
          if (parts) {
            parts.background[i] = background / sum;
            parts.skin[i] = (body + face) / sum;
            parts.clothes[i] = clothes / sum;
            parts.accessory[i] = accessory / sum;
          }
        }
        return parts ?? hair;
      });
    },
    async hair(frame, eyes, mono = false) {
      const mask = await run(
        'hair',
        frame,
        ([logits]) => {
          if (logits.length !== 512 * 512 * 2) throw Error('Unexpected hair mask dimensions.');
          // Softmax(logits)[1] = sigmoid(hair − background).
          const mask = new Float32Array(512 * 512);
          for (let i = 0; i < mask.length; i++) {
            mask[i] = 1 / (1 + Math.exp(logits[2 * i] - logits[2 * i + 1]));
          }
          return mask;
        },
        mono
          ? (src, tensor) => {
              sample(src, 512, 4, tensor);
              for (let i = 0; i < tensor.length; i += 4) {
                const gray = tensor[i] * 0.299 + tensor[i + 1] * 0.587 + tensor[i + 2] * 0.114;
                tensor[i] = tensor[i + 1] = tensor[i + 2] = gray;
              }
            }
          : undefined,
      );
      if (!validEyes(frame, eyes)) return mask;
      return this.correct(frame, mask, eyes);
    },
    // An unblended guide is exposed for the paper's diagnostic comparisons.
    async predictGuide(frame, mask, eyes) {
      if (!validEyes(frame, eyes)) throw Error('A valid pair of eye points is required.');
      let guide;
      return run(
        'correction',
        frame,
        ([p]) => ({ guide: { floats: guide.floats.slice(), gray: guide.gray }, raw: p.slice() }),
        (source, tensor) => {
          guide = guideInputs(source, mask, eyes, tensor);
        },
      );
    },
    async correct(frame, mask, eyes) {
      if (!validEyes(frame, eyes)) return mask;
      if (crownEvidence(frame, eyes, mask).mass < 0.19) return mask.fill(0);
      let guide;
      return run(
        'correction',
        frame,
        ([output]) => {
          if (output.length !== 96 * 96) throw Error('Invalid correction output.');
          return recover(frame, mask, guide, output);
        },
        (source, tensor) => {
          guide = guideInputs(source, mask, eyes, tensor);
        },
      );
    },
    async face(frame, face, inspect) {
      if (face === undefined) face = await locate(frame);
      if (!face || face.multiple || face.score < 0.62) return face;
      return run(
        'mesh',
        frame,
        (outputs) => {
          const measured = refine(outputs, frame, face);
          // Calibration uses the same crop and inference path as the SDK.
          // The observer receives a borrowed view only during this call.
          inspect?.(outputs[0], face.region);
          return measured;
        },
        face,
      );
    },
    dispose,
  };
}

// Bilinear center sampling. BlazeFace expects a letterboxed square and a
// [-1,1] range. The hair model uses a stretched RGB frame in [0,1] and
// a fourth prior-mask channel, zeroed here to avoid leaving motion trails.
function sample({ width, height, data }, size, channels, floats, window) {
  const face = size === 128;
  const inWidth = window?.edge ?? (face ? Math.max(width, height) : width);
  const inHeight = face ? inWidth : height;
  const padX = window ? -window.x : (inWidth - width) / 2,
    padY = window ? -window.y : (inHeight - height) / 2;
  const factor = channels === 3 ? 1 / 127.5 : 1 / 255;
  const lo = channels === 3 ? -1 : 0;
  const tilt = window?.turn;
  const ac = tilt ? Math.cos(tilt) : 1,
    bc = tilt ? Math.sin(tilt) : 0;
  let offset = 0;
  for (let j = 0; j < size; j++) {
    let y = ((j + 0.5) * inHeight) / size - padY - 0.5;
    let top = Math.max(0, Math.min(height - 1, Math.floor(y)));
    let bottom = Math.min(height - 1, top + 1);
    let v = Math.max(0, y - top);
    for (let i = 0; i < size; i++, offset += channels) {
      let x = ((i + 0.5) * inWidth) / size - padX - 0.5;
      if (tilt) {
        const dx = ((i + 0.5 - size / 2) * inWidth) / size,
          dy = ((j + 0.5 - size / 2) * inHeight) / size;
        x = ac * dx - bc * dy + inWidth * 0.5 - padX - 0.5;
        y = bc * dx + ac * dy + inHeight * 0.5 - padY - 0.5;
        top = Math.max(0, Math.min(height - 1, Math.floor(y)));
        bottom = Math.min(height - 1, top + 1);
        v = Math.max(0, y - top);
      }
      if (x < -0.5 || y < -0.5 || x >= width - 0.5 || y >= height - 0.5) {
        floats[offset] = floats[offset + 1] = floats[offset + 2] = lo;
        continue;
      }
      const left = Math.max(0, Math.min(width - 1, Math.floor(x)));
      const right = Math.min(width - 1, left + 1);
      const u = Math.max(0, x - left);
      const ul = (top * width + left) * 4,
        ur = (top * width + right) * 4;
      const bl = (bottom * width + left) * 4,
        br = (bottom * width + right) * 4;
      for (let c = 0; c < 3; c++) {
        const a = data[ul + c] + u * (data[ur + c] - data[ul + c]);
        const b = data[bl + c] + u * (data[br + c] - data[bl + c]);
        floats[offset + c] = (a + v * (b - a)) * factor + lo;
      }
    }
  }
  if (window?.cut !== undefined) {
    // A scout can hide the lower face. Every final landmark check
    // resamples from the original frame, including the covered area.
    const row = Math.max(1, Math.min(size, Math.round(window.cut * size)));
    floats.fill(0, row * channels * size);
  }
  if (window?.mask) {
    const { x, y, r } = window.mask;
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const dx = ((i + 0.5) * inWidth) / size - padX - 0.5 - x;
        const dy = ((j + 0.5) * inHeight) / size - padY - 0.5 - y;
        if (dx * dx + dy * dy < r * r) {
          const at = 3 * (j * size + i);
          floats[at] = floats[at + 1] = floats[at + 2] = 0;
        }
      }
  }
}
