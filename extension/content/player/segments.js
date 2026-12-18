// A session belongs to one route, player, source and CID. Only playback
// actions are merged. Keep the original categories/times for the timeline.
(() => {
  'use strict';
  const episode = location.pathname.startsWith('/bangumi/play/');
  if (!episode && !/^\/(?:video|list)\//.test(location.pathname)) return;
  const selector = '#bilibili-player video, .bpx-player-video-wrap video';
  const { types, rules } = blSegmentConfig;
  let current, prefs;
  const enabled = () => prefs.enabled && (prefs.skipSponsors || (episode && prefs.previewRange));
  function route() {
    const params = new URLSearchParams(location.search);
    return [location.pathname, params.get('p') || '1', params.get('cid'), params.get('bvid')].join('|');
  }
  function identity() {
    let data;
    const event = episode ? 'bl-episode' : 'bl-media-id';
    const read = (e) => {
      if (typeof e.detail === 'string' && e.detail.length < 8192) data = e.detail;
    };
    document.addEventListener(event, read, { once: true });
    document.dispatchEvent(new Event(episode ? 'bl-read-episode' : 'bl-read-media-id'));
    document.removeEventListener(event, read);
    if (episode) {
      try {
        const info = JSON.parse(data);
        if (
          /^[1-9]\d{0,18}$/.test(info.cid) &&
          Array.isArray(info.rows) &&
          Number.isFinite(info.duration) &&
          info.duration > 0
        )
          return {
            bvid: /^BV[a-zA-Z0-9]{10}$/.test(info.bvid) ? info.bvid : '',
            cid: info.cid,
            rows: info.rows.slice(0, 16),
            episodeDuration: info.duration,
            preview: !!info.preview
          };
      } catch {}
      return null;
    }
    const match = /^(BV[a-zA-Z0-9]{10}):([1-9]\d{0,18})$/.exec(data);
    return match && { bvid: match[1], cid: match[2] };
  }
  function reset() {
    current?.abort();
    current = null;
  }
  function isCurrent(session) {
    return (
      current === session &&
      !session.signal.aborted &&
      session.v.isConnected &&
      session.v.currentSrc === session.src &&
      route() === session.page
    );
  }
  function verify(session) {
    if (!isCurrent(session) || !blConnected()) return false;
    const media = identity();
    if (
      media?.bvid === session.bvid &&
      media.cid === session.cid &&
      media.preview === session.preview &&
      media.episodeDuration === session.episodeDuration
    )
      return true;
    reset();
    return false;
  }
  // Retry a disconnected worker only for this read. A write may have already
  // reached the community even if the message channel closed before its reply.
  async function lookup(session) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await blMessage({ type: 'sponsors', bvid: session.bvid, cid: session.cid });
      } catch (error) {
        if (!isCurrent(session) || !blConnected()) return null;
        if (
          !/message (?:channel|port) closed before a response was received|receiving end does not exist/i.test(
            String(error?.message || error)
          )
        )
          throw error;
        if (attempt) return null;
        await new Promise((resolve) => setTimeout(resolve, 250));
        if (!verify(session)) return null;
      }
    }
  }
  function validRanges(rows, cid, duration) {
    if (!Number.isFinite(duration) || duration <= 0) return [];
    const ranges = [];
    for (const r of rows) {
      if (
        r?.cid !== cid ||
        !blSegmentConfig.supports(r.category, r.action) ||
        ![r.start, r.end, r.duration].every(Number.isFinite) ||
        r.start < 0 ||
        r.start >= duration ||
        r.end > duration + 1 ||
        Math.abs(r.duration - duration) > Math.max(2, Math.min(5, duration * 0.005))
      )
        continue;
      const end = Math.min(r.end, duration);
      if (r.action === 'poi' ? r.start !== r.end : end - r.start < 0.5 || end - r.start >= duration * 0.9)
        continue;
      ranges.push({ ...r, end });
    }
    return ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  }
  // Check the entire cluster before excluding elapsed or already-consumed
  // rows. Seeking into the middle must not bypass the whole-video safeguard.
  function protectLongRanges(rows, duration) {
    let group = [],
      end = 0;
    function finish() {
      if (group.length && end - group[0].start >= duration * 0.9) {
        for (const r of group) r.mode = 'mark';
      }
      group = [];
    }
    for (const r of rows) {
      if (r.mode !== 'once' && r.mode !== 'always') continue;
      if (r.start > end + 0.1) finish();
      group.push(r);
      end = Math.max(end, r.end);
    }
    finish();
  }
  function playback(session) {
    const { v, area, signal } = session;
    let timer,
      notice,
      expiry,
      prompt,
      editing = false;
    const consumed = new Set();
    // Even in always-skip mode the user must be able to undo a jump or
    // deliberately play a segment from the list. Release on leaving it.
    let replay;
    const key = (r) => [r.category, r.start, r.end].join(':');
    const inside = (r, t) => t >= r.start && t < r.end;
    function stop() {
      clearTimeout(timer);
    }
    function clearNotice() {
      clearTimeout(expiry);
      notice?.remove();
      notice = null;
    }
    function clearPrompt() {
      prompt?.el.remove();
      prompt = null;
    }
    function message(text, label, action) {
      const el = blCards.node('div', 'bl-skip', text);
      el.setAttribute('role', 'status');
      const button = blCards.node('button', '', label);
      button.type = 'button';
      button.onclick = (e) => {
        e.stopPropagation();
        if (e.isTrusted && verify(session)) action();
      };
      el.append(button);
      area.append(el);
      return el;
    }
    function watch(at, rows) {
      clearNotice();
      clearPrompt();
      replay = {
        start: Math.min(at, ...rows.map((r) => r.start)),
        end: Math.max(at, ...rows.map((r) => r.end)),
        keys: new Set(rows.map(key))
      };
      v.currentTime = at;
    }
    function skip(rows) {
      if (!verify(session)) return;
      const at = v.currentTime;
      const end = Math.max(...rows.map((r) => r.end));
      if (at >= end || !rows.some((r) => inside(r, at))) return clearPrompt();
      clearNotice();
      clearPrompt();
      for (const r of rows) if (r.mode === 'once') consumed.add(key(r));
      const name = [...new Set(rows.map((r) => types[r.category][0]))].join('、');
      v.currentTime = end;
      notice = message('已跳过' + name + ' ' + Math.max(1, Math.round(end - at)) + ' 秒', '撤销', () =>
        watch(at, rows)
      );
      expiry = setTimeout(clearNotice, 6000);
    }
    function check() {
      stop();
      if (!isCurrent(session) || editing || v.seeking) return;
      const t = v.currentTime;
      if (replay && !inside(replay, t)) replay = null;
      if (prompt && !inside(prompt.row, t)) clearPrompt();
      if (v.ended || v.readyState < 2 || v.playbackRate <= 0) return;
      let next = Infinity,
        manual;
      const auto = [];
      for (const r of session.actions) {
        if (r.end <= t + 0.04) continue;
        if (replay?.keys.has(key(r))) {
          next = Math.min(next, replay.end);
          continue;
        }
        if (r.mode === 'once' && consumed.has(key(r))) continue;
        if (r.start > t) next = Math.min(next, r.start);
        if (r.mode === 'manual') {
          if (inside(r, t)) {
            manual ??= r;
            next = Math.min(next, r.end);
          }
        } else auto.push(r);
      }
      if (!v.paused && auto.length && auto[0].start <= t) {
        const group = [];
        let end = auto[0].end;
        for (const r of auto) {
          if (r.start > end + 0.1) break;
          group.push(r);
          end = Math.max(end, r.end);
        }
        return skip(group);
      }
      if (manual && manual !== prompt?.row) {
        clearPrompt();
        const el = message(types[manual.category][0], '跳过', () => skip([manual]));
        el.classList.add('bl-skip-prompt');
        prompt = { row: manual, el };
      }
      if (!v.paused && Number.isFinite(next))
        timer = setTimeout(check, Math.max(35, ((next - t) * 1000) / v.playbackRate));
    }
    // No playback events for empty, disabled or display-only timelines.
    let listeners;
    function listen() {
      const active = session.actions.length > 0;
      if (active === !!listeners) return;
      if (!active) {
        listeners.abort();
        listeners = null;
        return;
      }
      listeners = new AbortController();
      const options = { signal: listeners.signal };
      for (const name of ['playing', 'ratechange', 'seeked']) v.addEventListener(name, check, options);
      for (const name of ['pause', 'waiting', 'seeking', 'ended'])
        v.addEventListener(
          name,
          () => {
            stop();
            if (name === 'seeking' || name === 'ended') clearPrompt();
          },
          options
        );
      v.addEventListener(
        'timeupdate',
        () => {
          if (document.hidden && !v.paused) check();
        },
        options
      );
      document.addEventListener('visibilitychange', check, options);
    }
    signal.addEventListener(
      'abort',
      () => {
        listeners?.abort();
        stop();
        clearNotice();
        clearPrompt();
      },
      { once: true }
    );
    return {
      watch(row) {
        if (verify(session))
          watch(
            row.start,
            session.ranges.filter((r) => inside(r, row.start))
          );
      },
      edit(value) {
        editing = value;
        stop();
        clearNotice();
        clearPrompt();
        if (!value) check();
      },
      update() {
        clearPrompt();
        listen();
        check();
      }
    };
  }
  function update(session) {
    if (!isCurrent(session)) return;
    session.rules = rules(prefs.segmentRules);
    session.markers = prefs.skipSponsors && prefs.segmentMarkers;
    // The native seek bar spans the entire episode even on a limited preview.
    // A preview cannot be submitted as a complete episode or seek past its end.
    const available = session.v.duration;
    const complete = !episode || (!session.preview && Math.abs(session.episodeDuration - available) <= 2);
    const preview = session.preview && available > 0 && available + 2 < session.episodeDuration;
    session.scale = preview ? session.episodeDuration : available;
    session.trialEnd = preview && prefs.previewRange ? available : 0;
    session.editable =
      complete &&
      !!session.bvid &&
      prefs.skipSponsors &&
      prefs.segmentEditor &&
      (!episode || prefs.episodeCommunity);
    session.all =
      prefs.skipSponsors && (complete || preview)
        ? validRanges(session.rows, session.cid, session.scale).filter((r) => !preview || r.end < available)
        : [];
    session.ranges = session.all.filter((r) => session.rules[r.category].mode !== 'off');
    for (const r of session.ranges) r.mode = r.action === 'skip' ? session.rules[r.category].mode : 'mark';
    protectLongRanges(session.ranges, session.v.duration);
    session.actions = session.ranges.filter((r) => r.mode !== 'mark');
    session.timeline.update();
    session.play.update();
  }
  async function refresh(v) {
    if (!enabled() || !v?.matches(selector) || !v.isConnected || !v.currentSrc || v.readyState < 1) return;
    const media = identity();
    if (!media || (!prefs.skipSponsors && !media.preview)) return reset();
    if (
      current?.v === v &&
      isCurrent(current) &&
      current.cid === media.cid &&
      current.bvid === media.bvid &&
      current.preview === media.preview &&
      current.episodeDuration === media.episodeDuration
    )
      return;
    reset();
    const ctrl = new AbortController();
    const session = (current = {
      ...media,
      v,
      page: route(),
      src: v.currentSrc,
      area: v.closest('.bpx-player-video-area,#bilibili-player') || v.parentElement,
      signal: ctrl.signal,
      abort: () => ctrl.abort(),
      verify: () => verify(session),
      rows: media.rows || [],
      loading: !!media.bvid && prefs.skipSponsors && (!episode || prefs.episodeCommunity)
    });
    session.play = playback(session);
    session.timeline = blSegmentTimeline(session, (draft) => {
      session.rows.push({ ...draft, cid: session.cid, action: 'skip' });
      update(session);
    });
    v.addEventListener('durationchange', () => update(session), { signal: session.signal });
    update(session);
    if (!session.loading) return;
    const rows = await lookup(session);
    if (!verify(session)) return;
    session.loading = false;
    session.failed = !Array.isArray(rows);
    if (!session.failed) {
      // Keep the station's OP/ED entry when the community marks the same cut.
      for (const row of rows) {
        if (
          episode &&
          session.all.some(
            (r) =>
              r.category === row.category &&
              r.action === row.action &&
              Math.abs(r.start - row.start) < 0.5 &&
              Math.abs(r.end - row.end) < 0.5
          )
        )
          continue;
        session.rows.push(row);
      }
    }
    update(session);
  }
  const sync = () => refresh(document.querySelector(selector)).catch(blReport);
  function configure() {
    if (episode) document.dispatchEvent(new Event(enabled() ? 'bl-episodes-start' : 'bl-episodes-stop'));
    if (!enabled()) return reset();
    if (current && isCurrent(current)) update(current);
    else sync();
  }
  blPage.settings
    .then((state) => {
      if (!state?.enabled || !blConnected() || blPage.kind === 'later') return;
      prefs = { ...state };
      for (const name of ['loadedmetadata', 'playing'])
        document.addEventListener(
          name,
          (e) => {
            if (
              e.target instanceof HTMLVideoElement &&
              (name === 'loadedmetadata' || !current || current.v !== e.target || !isCurrent(current))
            )
              refresh(e.target).catch(blReport);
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
      if (episode) document.addEventListener('bl-episode-ready', sync);
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !prefs.enabled) return;
        if (changes.enabled?.newValue === false) {
          prefs.enabled = prefs.skipSponsors = false;
          return configure();
        }
        const keys = [
          'skipSponsors',
          'segmentRules',
          'segmentMarkers',
          'segmentEditor',
          'episodeCommunity',
          'previewRange'
        ];
        if (!keys.some((k) => changes[k])) return;
        for (const k of keys) if (changes[k]) prefs[k] = blPreference(k, changes[k].newValue);
        if (episode && (changes.episodeCommunity || changes.skipSponsors)) reset();
        configure();
      });
      configure();
    })
    .catch(blReport);
})();
