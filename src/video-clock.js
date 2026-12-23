// Prefer decoded-frame notifications. A camera can still deliver video when
// a browser stops presenting a hidden <video> to the compositor. If the
// playback clock advances without a callback, hand this session to the
// display clock once. Both paths share the same serial renderer.
export function videoClock(video, render) {
  let notified = typeof video.requestVideoFrameCallback === 'function';
  let cancelled = false,
    handle,
    timer;
  let played = video.currentTime;
  let heard = false;
  let counter, countedAt, countedTime;
  let silent = 0;
  function decodedFrames() {
    try {
      const quality = video.getVideoPlaybackQuality?.();
      const decoded = quality?.totalVideoFrames - (quality?.droppedVideoFrames ?? 0);
      if (Number.isFinite(decoded) && decoded > 0) return decoded;
    } catch {
      // Some MediaStream implementations don't report playback quality.
    }
  }
  let atStart = decodedFrames();
  function cancelEvent() {
    clearInterval(timer);
    try {
      video.cancelVideoFrameCallback?.(handle);
    } catch {
      // A late callback is inert even if a browser dropped its handle.
    }
  }
  function stop() {
    if (cancelled) return;
    cancelled = true;
    if (notified) cancelEvent();
    else cancelAnimationFrame(handle);
  }
  function animation(now) {
    if (cancelled || notified) return;
    handle = requestAnimationFrame(animation);
    if (video.paused && !video.ended) return;
    // Avoid repainting the same decoded frame as currentTime advances.
    // A zero or missing frame count is common on MediaStream sources.
    if (!video.ended && video.readyState >= 2) {
      const decoded = decodedFrames();
      if (decoded !== undefined) {
        if (decoded === counter) {
          // A hidden video may stop incrementing the presentation count
          // even though the media clock and camera keep advancing. Ignore
          // isolated duplicate ticks, then follow the media time until
          // presentation data becomes reliable again.
          if (
            now - countedAt < 240 ||
            !Number.isFinite(video.currentTime) ||
            video.currentTime === countedTime
          )
            return;
          countedTime = video.currentTime;
          return render(now);
        }
        countedAt = now;
        countedTime = video.currentTime;
        counter = decoded;
        return render(now, { presentedFrames: decoded });
      }
    }
    return render(now);
  }
  function switchClock() {
    notified = false;
    cancelEvent();
    handle = requestAnimationFrame(animation);
  }
  function next() {
    try {
      handle = video.requestVideoFrameCallback(event);
    } catch (error) {
      if (typeof requestAnimationFrame !== 'function') throw error;
      switchClock();
    }
  }
  function event(now, metadata) {
    if (cancelled || !notified) return;
    heard = true;
    played = video.currentTime;
    next();
    return render(now, metadata);
  }
  if (notified) {
    if (typeof requestAnimationFrame === 'function') {
      timer = setInterval(() => {
        if (cancelled || !notified) return;
        if (video.ended) {
          render(performance.now());
          stop();
          return;
        }
        const usable = !video.paused && video.readyState >= 2;
        silent = !heard && usable ? silent + 1 : 0;
        const decoded = decodedFrames();
        if (
          silent &&
          ((Number.isFinite(video.currentTime) && video.currentTime !== played) ||
            (decoded && decoded !== atStart) ||
            (silent >= 2 && video.srcObject?.active === true))
        )
          switchClock();
        atStart = decoded;
        heard = false;
      }, 450);
    }
    next();
  } else handle = requestAnimationFrame(animation);
  return stop;
}
