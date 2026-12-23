import { videoClock } from './video-clock.js';
import { createPhotoGuide } from './photo-guide.js';

const hints = {
  MOVING: 'Hold still for a moment.',
  LOW_DETAIL: 'Center your face and let the camera focus.',
  UNDEREXPOSED: 'Try more light in front of you.',
  OVEREXPOSED: 'Move away from bright glare.',
};

// Consecutive frames can each shift very little while a long inference
// drifts away from its original crop. Compare with that crop as well.
function changed(reference, pixels) {
  let total = 0;
  for (let y = 9; y < 37; ++y) {
    for (let x = 10; x < 38; ++x) {
      const k = (y * 48 + x) * 4;
      total += Math.abs(pixels[k + 1] - reference[k + 1]);
    }
  }
  return total > 28 * 28 * 12;
}

// The caller owns the video stream. One in-flight observation at most.
// The output and its reading always refer to the same decoded crop. A
// separate cheap motion guard runs even while inference is in progress.
export function scanSkin(video, output, { onReading, onError, maxFPS, mirror }, analyze, onStop) {
  const sample = document.createElement('canvas');
  const guard = document.createElement('canvas');
  guard.width = guard.height = 48;
  const small = guard.getContext('2d', { willReadFrequently: true });
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  const guide = createPhotoGuide();
  let busy = false,
    stopped = false,
    epoch = 0,
    due = 0,
    seen = -1,
    lastCheck = -Infinity;
  let lastHint,
    cancel,
    anchor,
    visible,
    size = 0;
  const clock = () => performance.now();
  function stop() {
    if (stopped) return;
    stopped = true;
    cancel?.();
    guide.reset();
    anchor = visible = undefined;
    sample.width = guard.width = 1;
    onStop();
  }
  function draw(g, n, w, h, side) {
    g.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? n : 0, 0);
    g.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, n, n);
  }
  function clear(hint) {
    epoch++;
    anchor = visible = undefined;
    if (lastHint === hint) return;
    lastHint = hint;
    output.clearRect(0, 0, output.canvas.width, output.canvas.height);
    onReading({ report: null, hint });
  }
  async function tick(time, metadata) {
    if (stopped) return;
    try {
      if (video.ended) return stop();
      const stamp = metadata?.mediaTime ?? video.currentTime;
      if (video.readyState < 2 || stamp === seen || time - lastCheck < 30) return;
      seen = stamp;
      lastCheck = time;
      const w = video.videoWidth,
        h = video.videoHeight,
        side = Math.min(w, h);
      if (side < 240) throw Error('Use a camera with at least 240 pixels on each side.');
      if (size !== side) {
        size = side;
        guide.reset();
        clear('Center your face in even light.');
      }
      draw(small, 48, w, h, side);
      const thumb = small.getImageData(0, 0, 48, 48);
      const quality = guide.sample(thumb, time);
      if (hints[quality.hint]) return clear(hints[quality.hint]);
      if ((anchor && changed(anchor, thumb.data)) || (visible && changed(visible, thumb.data))) {
        guide.reset();
        return clear(hints.MOVING);
      }
      if (quality.stillMs < 180 || busy || time < due) return;
      busy = true;
      const token = epoch;
      anchor = thumb.data;
      const n = Math.min(side, 512);
      due = time + 1000 / maxFPS - 4;
      try {
        if (sample.width !== n || sample.height !== n) sample.width = sample.height = n;
        draw(ctx, n, w, h, side);
        const started = clock();
        const frame = ctx.getImageData(0, 0, n, n);
        const report = await analyze({ width: n, height: n, data: frame.data }, token);
        if (stopped || token !== epoch) return;
        if (output.canvas.width !== n || output.canvas.height !== n)
          output.canvas.width = output.canvas.height = n;
        output.drawImage(sample, 0, 0);
        lastHint = undefined;
        visible = anchor;
        onReading({ report, hint: null, elapsedMs: clock() - started });
      } catch (e) {
        if (!e.retake) throw e;
        if (!stopped && epoch === token) clear(e.message);
      } finally {
        busy = false;
        anchor = undefined;
      }
    } catch (e) {
      if (stopped) return;
      stop();
      if (onError) onError(e);
      else console.error(e);
    }
  }
  cancel = videoClock(video, tick);
  return stop;
}
