// Only public media identity and the site's own OP/ED times cross worlds.
// Never carry over a previous part's identity during a player transition.
(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  if (!location.pathname.startsWith('/bangumi/play/')) {
    document.addEventListener('bl-read-media-id', () => {
      const state = document.getElementById('app')?.__vue__?.$store?.state || window.__INITIAL_STATE__;
      const video = state?.videoData;
      const id = location.pathname.match(/^\/video\/(BV\w+|av\d+)(?:\/|$)/)?.[1];
      const bvid = video?.bvid || state?.bvid;
      if (!/^BV[a-zA-Z0-9]{10}$/.test(bvid)) return;
      if (id ? id !== bvid && id !== 'av' + video?.aid : !location.pathname.startsWith('/list/')) return;
      const params = new URLSearchParams(location.search);
      if ((state.bvid && state.bvid !== bvid) || (params.has('bvid') && params.get('bvid') !== bvid)) return;
      const p = Number(params.get('p') || 1);
      if (!Number.isSafeInteger(p) || p < 1) return;
      const part = Array.isArray(video?.pages) ? video.pages.find((item) => item?.page === p) : null;
      const cid = String(state.cid || part?.cid || (p === 1 && video?.cid));
      if (!/^[1-9]\d{0,18}$/.test(cid) || (part && String(part.cid) !== cid) || (p > 1 && !part)) return;
      if (params.has('cid') && params.get('cid') !== cid) return;
      document.dispatchEvent(new CustomEvent('bl-media-id', { detail: bvid + ':' + cid }));
    });
    return;
  }

  function episode(data) {
    const info = data?.video_info;
    const ep = data?.play_view_business_info?.episode_info;
    const extra = data?.video_extra?.clip_info;
    const clips = extra?.length ? extra : info?.clip_info_list;
    if (!data?.arc || !info || (ep?.cid && ep.cid !== data.arc.cid)) return;
    const cid = String(data.arc.cid);
    const duration = info?.timelength / 1000;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const rows = [];
    for (const clip of Array.isArray(clips) ? clips.slice(0, 16) : []) {
      const type = clip?.clip_type ?? clip?.clipType;
      const category =
        type === 1 || type === 'CLIP_TYPE_OP'
          ? 'intro'
          : type === 2 || type === 'CLIP_TYPE_ED'
            ? 'outro'
            : '';
      if (category && Number.isFinite(clip.start) && Number.isFinite(clip.end))
        rows.push({ category, action: 'skip', start: clip.start, end: clip.end, cid, duration });
    }
    return {
      ep: String(ep?.ep_id ?? data.supplement?.ogv_episode_info?.episode_id),
      ss: String(data.supplement?.ogv_season_info?.season_id),
      bvid: data.arc.bvid,
      cid,
      duration,
      preview: info.is_preview === true || info.is_preview === 1,
      rows
    };
  }
  const episodes = new Map();
  let stop,
    sequence = 0;
  function currentEpisode() {
    const path = /^\/bangumi\/play\/(ep|ss)(\d+)\/?$/.exec(location.pathname);
    if (!path) return;
    const initial = episode(window.__playinfo__?.result);
    const id = path[1] === 'ep' ? path[2] : initial?.ep;
    const item = episodes.get(id) || initial;
    if (item?.[path[1]] === path[2]) return item;
  }
  document.addEventListener('bl-read-episode', () => {
    const item = currentEpisode();
    if (item) document.dispatchEvent(new CustomEvent('bl-episode', { detail: JSON.stringify(item) }));
  });
  function notify() {
    if (stop && currentEpisode()) document.dispatchEvent(new Event('bl-episode-ready'));
  }
  // A navigation can finish just after the player response was received.
  window.navigation?.addEventListener('currententrychange', notify);
  // On in-page episode changes __playinfo__ still describes the first video.
  // Inspect a clone of just the player's own response. Do not issue a second request.
  document.addEventListener('bl-episodes-start', () => {
    if (stop) return;
    let active = true;
    const remove = blWatchFetch((url) => {
      if (/^(?:https:)?\/\/api\.bilibili\.com\/ogv\/player\/playview\?/.test(url)) {
        const id = new URL(url, location.href).searchParams.get('ep_id');
        const order = ++sequence;
        return async (response) => {
          if (!active || !response.ok || !id) return;
          const body = await response.clone().json();
          const item = body?.code === 0 && episode(body.data);
          if (!active || item?.ep !== id || episodes.get(id)?.order > order) return;
          item.order = order;
          episodes.delete(id);
          if (episodes.size >= 4) episodes.delete(episodes.keys().next().value);
          episodes.set(id, item);
          if (currentEpisode() === item) notify();
        };
      }
    });
    stop = () => {
      active = false;
      remove();
      stop = null;
    };
  });
  document.addEventListener('bl-episodes-stop', () => stop?.());
})();
