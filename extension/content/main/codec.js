// MAIN world, playback routes only. The player reads this preference during
// startup. Give only this document a hint, without changing persistent settings.
(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  const key = 'bilibili_player_codec_prefer_type';
  const automatic = (value) => value === null || value === '0';
  const video = '#bilibili-player video, .bpx-player-video-wrap video';
  const format = (codec) => {
    if (/^av01\./i.test(codec)) return '3';
    if (/^(?:hvc1|hev1)\./i.test(codec)) return '1';
    if (/^(?:avc1|avc3)\./i.test(codec)) return '2';
  };
  function frameRate(value) {
    const [numerator, denominator = '1'] = String(value).split('/');
    const fps = Number(numerator) / Number(denominator);
    return fps > 0 && fps <= 240 ? fps : 0;
  }
  // Some pages publish DASH metadata before the first player read. Only
  // compare representations of the SAME quality. Never fall back to a lower
  // resolution just to find a preferred codec, or read signed media URLs.
  function streams() {
    const data = window.__playinfo__?.data;
    const tracks = data?.dash?.video;
    if (!Array.isArray(tracks) || !Number.isInteger(data.quality)) return null;
    const choices = new Map();
    for (const t of tracks.slice(0, 128)) {
      if (!t || t.id !== data.quality || typeof t.codecs !== 'string' || !/^[a-z0-9.]{5,80}$/i.test(t.codecs))
        continue;
      const id = format(t.codecs);
      const fps = frameRate(t.frameRate || t.frame_rate);
      if (
        !id ||
        !fps ||
        ![t.width, t.height, t.bandwidth].every((n) => Number.isInteger(n) && n > 0) ||
        t.width > 16384 ||
        t.height > 16384 ||
        t.bandwidth > 1000000000
      )
        continue;
      choices.set(id, {
        id,
        codec: t.codecs,
        width: t.width,
        height: t.height,
        framerate: fps,
        bitrate: t.bandwidth
      });
    }
    return choices.size ? [...choices.values()] : null;
  }
  function representative(uhd) {
    const list = uhd
      ? ['av01.0.13M.08', 'hvc1.1.6.L153.90', 'avc1.640034']
      : ['av01.0.09M.08', 'hvc1.1.6.L123.90', 'avc1.64002A'];
    return list.map((codec) => ({
      id: format(codec),
      codec,
      width: uhd ? 3840 : 1920,
      height: uhd ? 2160 : 1080,
      framerate: 60,
      bitrate: uhd ? 20000000 : 8000000
    }));
  }
  async function efficient(track, rate) {
    const { codec, width, height, framerate, bitrate } = track;
    const contentType = 'video/mp4; codecs="' + codec + '"';
    try {
      if (!MediaSource.isTypeSupported(contentType)) return false;
      const info = await navigator.mediaCapabilities.decodingInfo({
        type: 'media-source',
        video: {
          contentType,
          width,
          height,
          framerate: framerate * rate,
          bitrate: Math.round(bitrate * rate)
        }
      });
      return info.supported && info.smooth && info.powerEfficient;
    } catch {
      // An unsupported HEVC/AV1 profile must not disqualify other tracks.
      return false;
    }
  }
  async function choose(tracks, rate, exact) {
    if (tracks.length < 2) return null;
    const supported = await Promise.all(tracks.map((t) => efficient(t, rate)));
    const candidates = tracks.filter((_, i) => supported[i]);
    if (!candidates.length) return undefined;
    if (candidates.length === tracks.length) return null;
    // When both choices are efficient prefer the lighter transfer for this
    // rendition. The player retains ABR, final track selection and recovery.
    if (exact) candidates.sort((a, b) => a.bitrate - b.bitrate);
    return candidates[0].id;
  }
  async function recommend(rate) {
    if (!navigator.mediaCapabilities?.decodingInfo || !window.MediaSource?.isTypeSupported) return;
    const exact = streams();
    const screen = window.screen;
    const uhd = screen && Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1) > 1920;
    const tracks = exact || representative(uhd);
    let hint = await choose(tracks, rate, !!exact);
    if (hint === undefined && rate > 1) hint = await choose(tracks, 1, !!exact);
    if (hint === undefined && !exact && uhd) hint = await choose(representative(false), 1, false);
    return hint;
  }
  async function start(event) {
    const store = window.localStorage;
    if (!automatic(store.getItem(key))) return;
    const rate = Number.isFinite(event.detail) && event.detail > 1 && event.detail <= 4 ? event.detail : 1;
    let hint = await recommend(rate);
    if (
      !hint ||
      performance.now() > 3500 ||
      document.querySelector(video)?.readyState ||
      !automatic(store.getItem(key))
    )
      return;
    // Storage is an exotic WebIDL object. Defining a property on the instance
    // writes a storage entry. Wrap the method briefly and restore its descriptor.
    const proto = Storage.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'getItem');
    if (!descriptor?.configurable || typeof descriptor.value !== 'function') return;
    const original = descriptor.value;
    let active = true,
      consumed = false;
    function getItem(name) {
      const actual = Reflect.apply(original, this, arguments);
      if (!active || this !== store || name !== key || !automatic(actual)) return actual;
      consumed = true;
      return hint ?? actual;
    }
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let timeout;
    function release() {
      active = false;
      if (proto.getItem === getItem) Object.defineProperty(proto, 'getItem', descriptor);
      lifetime.abort();
      clearTimeout(timeout);
    }
    function media(e) {
      if (e.target instanceof HTMLVideoElement && e.target.matches(video)) release();
    }
    Object.defineProperty(proto, 'getItem', { ...descriptor, value: getItem });
    timeout = setTimeout(release, 12000);
    // Server data can arrive after document_start. Reconsider only before the
    // very first use so that the native menu and the player see one answer.
    if (document.readyState === 'loading') {
      document.addEventListener(
        'readystatechange',
        () => {
          if (!active || consumed) return;
          const exact = streams();
          if (exact)
            choose(exact, rate, true)
              .then((value) => {
                if (active && !consumed) hint = value;
              })
              .catch(() => {});
        },
        { once: true, signal }
      );
    }
    document.addEventListener('bl-stop-codec', release, { once: true, signal });
    window.addEventListener('pagehide', release, { once: true, signal });
    window.addEventListener(
      'storage',
      (e) => {
        if (e.key === key || e.key === null) release();
      },
      { signal }
    );
    document.addEventListener('loadedmetadata', media, { capture: true, signal });
    document.addEventListener('error', media, { capture: true, signal });
    document.addEventListener(
      'change',
      (e) => {
        if (e.target.closest?.('.bpx-player-ctrl-setting-codec')) release();
      },
      { capture: true, signal }
    );
  }
  // No access to extension APIs or account information from the page.
  document.addEventListener('bl-efficient-codec', (event) => start(event).catch(() => {}), { once: true });
})();
