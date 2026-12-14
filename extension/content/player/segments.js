// Only attach playback listeners when a verified segment exists. Session lifetime
// is the intersection of one route, one player, one media source and one CID.
(() => {
  'use strict';
  if (!/^\/(?:video|list)\//.test(location.pathname)) return;
  const selector = '#bilibili-player video, .bpx-player-video-wrap video';
  const route = () => location.pathname + '?p=' + (new URLSearchParams(location.search).get('p') || 1);
  let current,
    enabled = false;
  function identity() {
    let data;
    const read = (e) => {
      if (typeof e.detail === 'string') data = e.detail;
    };
    document.addEventListener('bl-media-id', read, { once: true });
    document.dispatchEvent(new Event('bl-read-media-id'));
    document.removeEventListener('bl-media-id', read);
    const match = /^(BV[a-zA-Z0-9]{10}):([1-9]\d{0,18})$/.exec(data);
    return match && { bvid: match[1], cid: match[2] };
  }
  function validRanges(rows, cid, duration) {
    if (!Array.isArray(rows) || !Number.isFinite(duration) || duration <= 0) return [];
    const ranges = [];
    for (const row of rows
      .filter(
        (r) =>
          r.cid === cid &&
          r.start >= 0 &&
          r.end - r.start >= 0.5 &&
          r.end <= duration + 1 &&
          r.end - r.start < duration * 0.9 &&
          Math.abs(r.duration - duration) <= Math.max(2, Math.min(5, duration * 0.005))
      )
      .sort((a, b) => a.start - b.start)) {
      const last = ranges.at(-1);
      const end = Math.min(row.end, duration);
      if (last && row.start <= last.end + 0.1) last.end = Math.max(last.end, end);
      else ranges.push({ start: row.start, end });
    }
    return ranges.filter((r) => r.end - r.start < duration * 0.9);
  }
  function reset() {
    current?.abort();
    current = null;
  }
  function install(session, ranges) {
    const { v, signal } = session;
    let timer, notice, expiry;
    function clearNotice() {
      clearTimeout(expiry);
      notice?.remove();
      notice = null;
    }
    function stop() {
      clearTimeout(timer);
    }
    function undoButton(range, previous) {
      clearNotice();
      notice = document.createElement('div');
      notice.className = 'bl-skip';
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.textContent = '撤销';
      undo.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isCurrent(session)) return;
        range.ignored = true;
        clearNotice();
        v.currentTime = previous;
      });
      notice.append('已跳过 ' + Math.round(range.end - previous) + ' 秒广告', undo);
      (v.closest('.bpx-player-video-area,#bilibili-player') || v.parentElement).append(notice);
      expiry = setTimeout(clearNotice, 6000);
    }
    function check() {
      stop();
      if (!isCurrent(session) || v.ended || v.paused || v.seeking || v.readyState < 2 || v.playbackRate <= 0)
        return;
      const t = v.currentTime;
      const range = ranges.find((r) => !r.ignored && r.end - t > 0.08);
      if (!range) return;
      if (t < range.start) {
        timer = setTimeout(check, Math.max(40, ((range.start - t) * 1000) / v.playbackRate));
        return;
      }
      // Verify again at the actual seek. A delayed response from a previous P
      // must never move the current video.
      const media = identity();
      if (media?.bvid !== session.bvid || media.cid !== session.cid) return reset();
      range.ignored = true;
      v.currentTime = range.end;
      undoButton(range, t);
    }
    signal.addEventListener(
      'abort',
      () => {
        stop();
        clearNotice();
      },
      { once: true }
    );
    for (const name of ['playing', 'ratechange', 'seeked']) v.addEventListener(name, check, { signal });
    for (const name of ['pause', 'waiting', 'seeking', 'ended']) v.addEventListener(name, stop, { signal });
    // Browsers throttle long timers in background tabs. Only use timeupdate
    // there, never a polling loop or requestAnimationFrame.
    v.addEventListener(
      'timeupdate',
      () => {
        if (
          document.hidden &&
          !v.paused &&
          !v.seeking &&
          ranges.some((r) => !r.ignored && v.currentTime >= r.start && v.currentTime < r.end)
        )
          check();
      },
      { signal }
    );
    document.addEventListener('visibilitychange', check, { signal });
    check();
  }
  function isCurrent(session) {
    return (
      current === session &&
      session.v.isConnected &&
      session.v.currentSrc === session.src &&
      route() === session.page
    );
  }
  // The worker can disappear while the community lookup is pending. Only
  // replay this read, once, and only for the same video and part.
  async function lookup(session) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await blMessage({ type: 'sponsors', bvid: session.bvid });
      } catch (error) {
        if (!isCurrent(session) || !blConnected()) return [];
        if (
          !/message (?:channel|port) closed before a response was received|receiving end does not exist/i.test(
            String(error?.message || error)
          )
        )
          throw error;
        if (attempt) return [];
        await new Promise((resolve) => setTimeout(resolve, 250));
        if (!isCurrent(session) || !blConnected()) return [];
        const media = identity();
        if (media?.bvid !== session.bvid || media.cid !== session.cid) return [];
      }
    }
  }
  async function refresh(v) {
    if (!enabled || !v?.matches(selector) || !v.isConnected || !v.currentSrc || v.readyState < 1) return;
    const page = route(),
      src = v.currentSrc;
    const media = identity();
    if (!media) return reset();
    if (
      current?.v === v &&
      current.page === page &&
      current.src === src &&
      current.cid === media.cid &&
      current.bvid === media.bvid
    )
      return;
    reset();
    const ctrl = new AbortController();
    const session = (current = { ...media, v, page, src, signal: ctrl.signal, abort: () => ctrl.abort() });
    const rows = await lookup(session);
    if (!isCurrent(session)) return;
    if (!Number.isFinite(v.duration) && rows?.length) {
      v.addEventListener(
        'durationchange',
        () => {
          if (current !== session) return;
          reset();
          refresh(v).catch(blReport);
        },
        { once: true, signal: session.signal }
      );
      return;
    }
    const ranges = validRanges(rows, media.cid, v.duration);
    if (ranges.length) install(session, ranges);
  }
  const sync = () => refresh(document.querySelector(selector)).catch(blReport);
  blPage.settings
    .then((prefs) => {
      if (!prefs?.enabled || !prefs.skipSponsors || !blConnected()) return;
      enabled = true;
      document.addEventListener(
        'loadedmetadata',
        (e) => {
          if (e.target instanceof HTMLVideoElement) refresh(e.target).catch(blReport);
        },
        true
      );
      document.addEventListener(
        'playing',
        (e) => {
          if (e.target instanceof HTMLVideoElement && !current) refresh(e.target).catch(blReport);
        },
        true
      );
      document.addEventListener(
        'emptied',
        (e) => {
          if (current?.v === e.target) reset();
        },
        true
      );
      window.navigation?.addEventListener('currententrychange', () => {
        if (current && current.page !== route()) reset();
      });
      window.addEventListener('pagehide', reset);
      window.addEventListener('pageshow', sync);
      chrome.storage.onChanged.addListener((changes, area) => {
        if (
          area === 'local' &&
          (changes.enabled?.newValue === false || changes.skipSponsors?.newValue === false)
        ) {
          enabled = false;
          reset();
        }
      });
      sync();
    })
    .catch(blReport);
})();
