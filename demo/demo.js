import { buildProbe } from '../src/probes.js';
import { createBrowserClient } from '../src/index.js';

const get = (id) => document.getElementById(id);
const view = get('view'),
  ctx = view.getContext('2d'),
  video = get('video');
const snapshot = document.createElement('canvas');
const source = snapshot.getContext('2d', { willReadFrequently: true });
const engine = createBrowserClient();
const zones = {
  forehead: 'Forehead',
  image_left_cheek: 'Left cheek',
  nose: 'Nose',
  image_right_cheek: 'Right cheek',
};
const percent = (n) => n.toFixed(1) + '%';
const tabs = ['hair', 'skin', 'probe'];
let trial,
  covered,
  model = 'covers';
let seq = 0,
  mode = 'hair',
  layer = 'refined',
  selected = 'image_left_cheek';
let photo,
  badge = 'Synthetic example',
  display,
  hair,
  skin,
  session;
function state(text, error = false) {
  if (get('status').textContent !== text) get('status').textContent = text;
  get('status').classList.toggle('error', error);
}
function press(el, value) {
  el.setAttribute('aria-pressed', String(value));
}
function clear() {
  hair = skin = display = covered = trial = undefined;
  get('probe-data').hidden = true;
  get('skin-data').hidden = get('hair-data').hidden = true;
  get('freeze').disabled = true;
}
function paint(frame, mask, n, opacity) {
  if (!frame) return;
  if (view.width !== frame.width || view.height !== frame.height) {
    view.width = frame.width;
    view.height = frame.height;
  }
  if (!mask) return ctx.putImageData(frame, 0, 0);
  const data = frame.data.slice(),
    step = n / frame.width;
  for (let y = 0, k = 0; y < frame.height; y++) {
    const row = Math.floor((y + 0.5) * step) * n;
    for (let x = 0; x < frame.width; x++, k += 4) {
      const a = mask[row + Math.floor((x + 0.5) * step)] >= 0.5 ? opacity : 0;
      if (a) {
        data[k] *= 1 - a;
        data[k + 1] += (215 - data[k + 1]) * a;
        data[k + 2] += (182 - data[k + 2]) * a;
      }
    }
  }
  ctx.putImageData(new ImageData(data, frame.width, frame.height), 0, 0);
}
function showHair() {
  if (!hair) return;
  for (const b of get('layers').children) press(b, b.dataset.image === layer);
  const mask = hair[layer];
  paint(photo, mask, 512, 0.58);
  get('hair-data').hidden = false;
  let area = 0,
    changed = 0;
  for (let i = 0; i < hair.prior.length; i++) {
    area += mask?.[i] >= 0.5;
    changed += hair.prior[i] >= 0.5 !== hair.refined[i] >= 0.5;
  }
  get('area').textContent = mask ? percent((100 * area) / mask.length) : 'Photo only';
  get('change').textContent = percent((100 * changed) / hair.prior.length);
}
for (const b of get('layers').children)
  b.onclick = () => {
    layer = b.dataset.image;
    showHair();
  };
for (const [key, label] of Object.entries(zones)) {
  const button = document.createElement('button');
  button.append(document.createElement('i'), document.createTextNode(label));
  button.dataset.key = key;
  button.onclick = () => {
    selected = key;
    showSkin();
  };
  get('zones').append(button);
}
function showSkin() {
  if (!skin) return;
  const { metrics, mask } = skin;
  if (!metrics.zones[selected]) selected = 'image_left_cheek';
  for (const button of get('zones').children) {
    const { key } = button.dataset;
    const zone = metrics.zones[key];
    button.disabled = !zone;
    button.firstChild.style.backgroundColor = zone?.median_color ?? '';
    button.title = zones[key] + ' · ' + (zone?.median_color ?? 'unavailable');
    press(button, key === selected);
  }
  const z = metrics.zones[selected];
  get('balance').textContent =
    'Cheek brightness differs by ' + percent(metrics.cheek_light_difference_pct) + '.';
  get('color').textContent = z.median_color;
  get('tone').textContent = percent(z.tone_variation_pct);
  get('texture').textContent = percent(z.texture_pct);
  get('highlights').textContent = percent(z.highlights_pct);
  get('skin-data').hidden = false;
  paint(display, mask.pixels, mask.width, 0.62);
}
const variants = { prior: 'Base', refit: 'Standard', covers: 'Flat', mixed: 'Mixed' };
const bars = {};
for (const [key, title] of Object.entries(variants)) {
  const item = document.createElement('div');
  const name = document.createElement('span');
  const number = document.createElement('strong');
  const bar = document.createElement('meter');
  bar.min = 0;
  bar.max = 1;
  bar.setAttribute('aria-label', title + ' error');
  name.textContent = title;
  item.append(name, bar, number);
  get('errors').append(item);
  bars[key] = { bar, number };
}
function showTrial() {
  if (!trial) return;
  for (const button of get('versions').children) press(button, button.dataset.model === model);
  for (const [key, { bar, number }] of Object.entries(bars)) {
    bar.value = trial.scores[key];
    number.textContent = percent(100 * bar.value);
  }
  get('probe-data').hidden = false;
  paint(covered, trial[model], 512, 0.58);
}
for (const button of get('versions').children)
  button.onclick = () => {
    model = button.dataset.model;
    showTrial();
  };
get('object').onchange = () => analyze();
function controls() {
  for (const id of tabs) press(get(id), mode === id);
  for (const id of ['upload', 'reset', 'live']) get(id).hidden = !!session;
  for (const id of ['freeze', 'stop']) get(id).hidden = !session;
  get('badge').textContent = session ? 'Live · Local' : badge;
}
async function analyze() {
  const ticket = ++seq;
  clear();
  controls();
  if (!photo) return;
  paint(photo);
  state('Checking this photo on your device…');
  try {
    if (mode === 'probe') {
      // Study coordinates are defined on a square 384 px image.
      let frame = photo;
      if (photo.width !== 384 || photo.height !== 384) {
        snapshot.width = snapshot.height = 384;
        source.drawImage(view, 0, 0, 384, 384);
        frame = source.getImageData(0, 0, 384, 384);
        snapshot.width = snapshot.height = 1;
      }
      const condition = get('object').value;
      const result = await engine.probe(frame, condition);
      if (ticket !== seq) return;
      trial = result;
      covered = new ImageData(buildProbe(condition).apply(frame).data, 384, 384);
      showTrial();
      state('One photo, one object, four masks.');
      return;
    }
    const result = await engine[mode](photo);
    if (ticket !== seq) return;
    if (mode === 'hair') {
      hair = result;
      showHair();
    } else {
      skin = result;
      display = photo;
      showSkin();
    }
    const note =
      mode === 'hair' && badge.startsWith('B055')
        ? 'B055 had the largest overlap gain in the extension.'
        : mode === 'hair' && badge.startsWith('B070')
          ? 'B070 had the largest overlap loss in the extension.'
          : skin?.warnings.includes('UNEVEN_LIGHT')
            ? 'Try more even lighting.'
            : 'Ready · Processed locally';
    state(note);
  } catch (e) {
    if (ticket === seq) state(e.message, true);
  }
}
function release() {
  const old = session;
  if (!old) return;
  session = undefined;
  ++seq;
  clearTimeout(old.timeout);
  clearInterval(old.timer);
  old.stop?.();
  old.stream?.getTracks().forEach((track) => track.stop());
  video.pause();
  video.srcObject = null;
  video.hidden = true;
  snapshot.width = snapshot.height = 1;
  clear();
  controls();
  paint(photo);
}
function fail(active, message) {
  if (session !== active) return;
  release();
  state(message, true);
}
async function start() {
  if (session) return;
  ++seq;
  mode = 'skin';
  clear();
  const active = (session = {});
  controls();
  state('Waiting for camera permission…');
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      return fail(active, 'Use localhost or HTTPS to open the camera.');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    if (active !== session || document.hidden) {
      stream.getTracks().forEach((t) => t.stop());
      if (active === session) release();
      return;
    }
    active.stream = stream;
    const track = stream.getVideoTracks()[0];
    if (!track || track.readyState === 'ended') return fail(active, 'Camera disconnected.');
    track.addEventListener('ended', () => fail(active, 'Camera disconnected.'), { once: true });
    active.timeout = setTimeout(() => fail(active, 'Camera did not start. Try a photo.'), 20000);
    video.srcObject = stream;
    video.hidden = false;
    const mirror = track.getSettings?.().facingMode !== 'environment';
    video.style.transform = mirror ? 'scaleX(-1)' : 'none';
    ctx.clearRect(0, 0, view.width, view.height);
    state('Center your face in even light.');
    await video.play();
    if (session !== active) return;
    clearTimeout(active.timeout);
    let last = video.currentTime,
      seen = performance.now();
    active.timer = setInterval(() => {
      if (active !== session) return;
      if (!track.muted && video.readyState >= 2 && last !== video.currentTime) {
        last = video.currentTime;
        seen = performance.now();
      }
      const age = performance.now() - seen;
      if (age > 4000) fail(active, 'Camera stopped. Try a photo.');
      else if (age > 700) {
        clear();
        ctx.clearRect(0, 0, view.width, view.height);
        state('Waiting for the camera…');
      }
    }, 250);
    active.stop = engine.startSkin(video, snapshot, {
      mirror,
      onReading: ({ report, hint }) => {
        if (active !== session) return;
        if (!report || track.muted || video.readyState < 2) {
          clear();
          ctx.clearRect(0, 0, view.width, view.height);
          state(hint || 'Waiting for a clear view.');
          return;
        }
        skin = report;
        display = source.getImageData(0, 0, snapshot.width, snapshot.height);
        showSkin();
        get('freeze').disabled = false;
        state(
          report.warnings.includes('UNEVEN_LIGHT')
            ? 'Try more even lighting.'
            : 'Live · Freeze to inspect the frame.',
        );
      },
      onError: (e) => fail(active, e.message),
    });
  } catch (e) {
    fail(
      active,
      e.name === 'NotAllowedError'
        ? 'Camera permission declined. You can open a photo.'
        : 'Camera unavailable. Try opening a photo.',
    );
  }
}
async function load(file, example = 'portrait') {
  release();
  const stamp = ++seq;
  clear();
  state('Reading photo…');
  try {
    if (
      file &&
      (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 16 * 1024 * 1024)
    )
      throw Error('Choose a JPEG, PNG or WebP under 16 MB.');
    if (!file && ['B055', 'B070'].includes(example)) {
      const response = await fetch('demo/' + example + '.rgba');
      if (!response.ok) throw Error('Example file unavailable.');
      const pixels = new Uint8ClampedArray(await response.arrayBuffer());
      if (stamp !== seq) return;
      photo = new ImageData(pixels, 384, 384);
      badge = example + ' · Synthetic';
      get('reset').value = example;
      return await analyze();
    }
    const blob = file || (await (await fetch('demo/portrait.webp')).blob());
    const bitmap = await createImageBitmap(blob);
    try {
      if (stamp !== seq) return;
      const side = Math.min(bitmap.width, bitmap.height);
      if (side < 240 || bitmap.width * bitmap.height > 32000000)
        throw Error('Use a photo between 240 px per side and 32 megapixels.');
      const n = Math.min(512, side);
      snapshot.width = snapshot.height = n;
      source.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, n, n);
      photo = source.getImageData(0, 0, n, n);
      snapshot.width = snapshot.height = 1;
      badge = file ? 'Your photo' : 'Synthetic example';
      get('reset').value = file ? 'custom' : 'portrait';
    } finally {
      bitmap.close();
    }
    await analyze();
  } catch (e) {
    if (stamp === seq) state(e.message || 'Unable to read this photo.', true);
  }
}
get('upload').onclick = () => get('file').click();
get('file').onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) load(f);
};
get('reset').onchange = (e) => load(null, e.target.value);
get('live').onclick = start;
get('stop').onclick = () => {
  release();
  analyze();
};
get('freeze').onclick = () => {
  if (!session || !display || get('freeze').disabled) return;
  photo = display;
  badge = 'Frozen frame';
  get('reset').value = 'custom';
  release();
  analyze();
};
for (const next of tabs)
  get(next).onclick = () => {
    if (next === mode) return;
    release();
    mode = next;
    analyze();
  };
document.addEventListener('visibilitychange', () => {
  if (document.hidden && session) {
    release();
    state('Camera stopped while the tab was hidden.');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && session) {
    release();
    analyze();
  }
});
window.addEventListener('pagehide', (e) => {
  release();
  if (!e.persisted) engine.close();
});
// Only public, fixed examples can be selected from an external link.
// A fragment never includes an uploaded image, camera setting or file path.
function openStudy() {
  const probe = { '#stripes': 'stripeBox', '#solid': 'flatBox', '#occlusion': 'dark' }[location.hash];
  if (!probe) return false;
  mode = 'probe';
  model = 'covers';
  get('object').value = probe;
  load(null, 'B070');
  if (window.scrollY > 150) get('view').scrollIntoView({ block: 'center' });
  return true;
}
window.addEventListener('hashchange', openStudy);
for (const link of document.querySelectorAll('.study a[href^="#"]')) {
  link.onclick = (event) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
      event.preventDefault();
      if (link.hash !== location.hash) history.pushState(null, '', link.hash);
      openStudy();
    }
  };
}
if (!openStudy()) load();
