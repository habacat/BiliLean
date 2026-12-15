// Keep the DASH response in the page, scoped to the active playback. Do not
// replace the player, modify manifests, synthesize signatures or persist URLs.
(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  const tracks = new Map();
  const active = {};
  const failed = new Set();
  let mode = 'auto',
    enabled = false,
    screen;
  const route = () => {
    const params = new URLSearchParams(location.search);
    return (
      location.pathname +
      '?p=' +
      (params.get('p') || 1) +
      '&cid=' +
      (params.get('cid') || '') +
      '&bvid=' +
      (params.get('bvid') || '')
    );
  };
  function read(data) {
    if (!data?.dash || data.is_drm || data.drm_tech_type || data.drm_type) return;
    const next = new Map();
    for (const type of ['video', 'audio']) {
      const items = data.dash[type];
      if (!Array.isArray(items)) continue;
      for (const track of items.slice(0, 128)) {
        if (!track || track.drm || track.contentProtection) continue;
        const backups = track.backupUrl ?? track.backup_url;
        const urls = [
          track.baseUrl || track.base_url,
          ...(Array.isArray(backups) ? backups.slice(0, 10) : [])
        ];
        const base = blSources.parse(urls[0]);
        if (!base) continue;
        const file = blSources.file(base);
        const matching = urls.filter((s) => {
          const u = blSources.parse(s);
          return u && blSources.file(u) === file;
        });
        const quality = Number(track.id) || 0;
        const format =
          Array.isArray(data.support_formats) && data.support_formats.find((f) => f?.quality === quality);
        const label =
          format?.new_description ||
          format?.display_desc ||
          (track.height ? track.height + 'P' : '画质 ' + quality);
        next.set(file, {
          type,
          urls: matching,
          quality,
          label,
          codec: String(track.codecs || '').split('.')[0]
        });
      }
    }
    if (!next.size) return;
    if (screen !== route()) failed.clear();
    const measured = data.volume?.measured_i;
    document.dispatchEvent(
      new CustomEvent('bl-loudness', { detail: Number.isFinite(measured) && measured < 0 ? measured : 0 })
    );
    tracks.clear();
    for (const [file, track] of next) tracks.set(file, track);
    screen = route();
    for (const type of ['video', 'audio']) if (!tracks.has(active[type])) delete active[type];
  }
  function routeRequest(xhr, method, url) {
    if (typeof url !== 'string' || !/^GET$/i.test(method)) return;
    if (
      /^(?:https:)?\/\/api\.bilibili\.com\/(?:x\/player\/(?:wbi\/)?playurl|pgc\/player\/(?:web\/)?playurl)(?:\?|$)/.test(
        url
      )
    ) {
      const page = route();
      xhr.addEventListener(
        'load',
        () => {
          if (!enabled || page !== route() || xhr.status !== 200) return;
          try {
            const info = xhr.responseType === 'json' ? xhr.response : JSON.parse(xhr.responseText);
            if (info.code === 0) read(info.data || info.result);
          } catch {}
        },
        { once: true }
      );
    } else if (url.includes('.m4s')) {
      const u = blSources.parse(url);
      if (u) {
        const file = blSources.file(u);
        if (!tracks.has(file)) read(window.__playinfo__?.data);
        const track = tracks.get(file);
        if (track && screen === route()) {
          active[track.type] = file;
          const target = mode !== 'auto' && !failed.has(file) && blSources.pick(track.urls, mode);
          if (target && target !== url) {
            const chosen = mode;
            const failure = () => {
              if (mode === chosen && tracks.get(file) === track) failed.add(file);
            };
            const group = new AbortController();
            for (const name of ['load', 'error', 'timeout', 'abort'])
              xhr.addEventListener(
                name,
                () => {
                  group.abort();
                  if (name === 'error' || name === 'timeout' || xhr.status >= 400) failure();
                },
                { capture: true, signal: group.signal }
              );
            return [method, target];
          }
        }
      }
    }
  }
  // Leave pages without a player alone.
  let observer,
    stopWatching,
    stopped = false;
  function install() {
    if (enabled || stopped || !document.querySelector('#bilibili-player,.bpx-player-container')) return;
    observer?.disconnect();
    stopWatching = blWatchXHR(routeRequest);
    enabled = true;
  }
  document.addEventListener('bl-route-set', (e) => {
    if (stopped) return;
    mode = typeof e.detail === 'string' ? e.detail : 'auto';
    failed.clear();
    install();
    if (!enabled && !observer) {
      observer = new MutationObserver(install);
      observer.observe(document, { childList: true, subtree: true });
      document.addEventListener('DOMContentLoaded', () => observer.disconnect(), { once: true });
      document.addEventListener('loadedmetadata', install, true);
    }
  });
  document.addEventListener(
    'bl-compat-stop',
    () => {
      stopped = true;
      enabled = false;
      observer?.disconnect();
      stopWatching?.();
      tracks.clear();
      document.removeEventListener('loadedmetadata', install, true);
    },
    { once: true }
  );
  document.addEventListener('bl-track-request', (e) => {
    if (!enabled) return;
    if (!tracks.size) read(window.__playinfo__?.data);
    if (screen !== route()) return;
    const action = e.detail;
    if (action !== 'menu' && action !== 'speed' && !Number.isSafeInteger(action)) return;
    const formats = new Map();
    if (action === 'menu' || action > 0)
      for (const item of tracks.values()) {
        if (item.type !== 'video' || !item.quality) continue;
        // Offer only renditions actually returned in this DASH manifest.
        // Prefer AVC for standalone files unless following the active track.
        if (!formats.has(item.quality) || item.codec === 'avc1') formats.set(item.quality, item);
      }
    const result = {
      current: tracks.get(active.video)?.quality,
      qualities: [...formats.values()].map((item) => [item.quality, item.label]).sort((a, b) => b[0] - a[0])
    };
    if (action !== 'menu')
      for (const type of ['video', 'audio']) {
        const track = type === 'video' && action > 0 ? formats.get(action) : tracks.get(active[type]);
        if (track) {
          result[type] = [
            blSources.pick(track.urls, mode),
            blSources.pick(track.urls, 'backup'),
            ...track.urls
          ].filter(Boolean);
          if (action === 'speed' && type === 'video')
            result.samples = blSources.rows.slice(1).map(([id]) => [id, blSources.pick(track.urls, id)]);
        }
      }
    document.dispatchEvent(new CustomEvent('bl-tracks', { detail: JSON.stringify(result) }));
  });
  document.addEventListener('bl-warm-stream', () => {
    if (!enabled || navigator.connection?.saveData) return;
    const origins = new Set();
    const pinned = blSources.host(mode);
    if (pinned) origins.add('https://' + pinned);
    else
      for (const key of ['video', 'audio']) {
        const row = tracks.get(active[key]);
        if (!row) continue;
        const url = blSources.parse(blSources.pick(row.urls, mode === 'auto' ? 'backup' : mode));
        if (url?.hostname.startsWith('upos-')) origins.add(url.origin);
      }
    for (const origin of origins) {
      const link = document.createElement('link');
      link.rel = 'preconnect';
      link.crossOrigin = 'anonymous';
      link.href = origin;
      document.head?.append(link);
      setTimeout(() => link.remove(), 10000);
    }
  });
})();
