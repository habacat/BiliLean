// Read only explicit IP-region labels already provided to Bilibili's page.
// No fetch interception, account tokens, remote scripts or per-user requests.
(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  const prefix = /^IP\s*(?:属地|归属地|所在地)\s*[:：]?\s*/i;
  function region(value) {
    if (value && typeof value === 'object') value = value.location ?? value.text;
    if (typeof value !== 'string') return '';
    const label = value.trim().replace(prefix, '').trim();
    if (
      !/^[\p{L}\u00b7 .()（）-]{1,32}$/u.test(label) ||
      !/\p{L}/u.test(label) ||
      /^(?:未知|暂无|不详|未公开|保密|undefined|null|unknown)$/i.test(label)
    )
      return '';
    return 'IP属地 ' + label;
  }
  function explicit(data) {
    const published = data?.pub_location_text ?? data?.pub_location;
    return (
      region(data?.ip_location) ||
      region(data?.ip_location_desc) ||
      region(data?.pub_ip_location) ||
      (typeof published === 'string' && prefix.test(published) ? region(published) : '')
    );
  }
  function profile(data) {
    const direct = explicit(data);
    if (direct) return direct.replace(/^IP属地 /, '属地 ');
    for (const tags of [data?.space_tag, data?.space_tag_bottom]) {
      if (!Array.isArray(tags)) continue;
      const tag = tags.find((t) => t?.type === 'location' && prefix.test(t.title));
      if (tag) return region(tag.title).replace(/^IP属地 /, '属地 ');
    }
    return '';
  }
  function mark(target, text) {
    if (!target) return;
    if (!text) {
      if (target.hasAttribute('data-bl-region')) target.removeAttribute('data-bl-region');
    } else if (target.dataset.blRegion !== text) target.dataset.blRegion = text;
  }

  // An author reply is evidence about that reply only. Never put it on a video
  // as the upload location or present it as a current profile location.
  let authorReply = null,
    account = null;
  function rememberReply(data, label) {
    if (!label || !data || location.hostname !== 'www.bilibili.com') return;
    const uid = String(data.mid_str || data.mid),
      oid = String(data.oid_str || data.oid);
    const timestamp = Number(data.ctime);
    if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || Number(data.type) !== 1) return;
    const video = (document.getElementById('app')?.__vue__?.$store?.state || window.__INITIAL_STATE__)
      ?.videoData;
    if (
      uid !== String(video?.owner?.mid) ||
      oid !== String(video?.aid) ||
      !/^\d+$/.test(uid) ||
      !/^\d+$/.test(oid)
    )
      return;
    if (authorReply?.oid === oid && authorReply.timestamp > timestamp) return;
    const text = label.replace(/^IP属地 /, '属地 ');
    if (authorReply?.oid === oid && authorReply.timestamp === timestamp && authorReply.text === text) return;
    authorReply = { uid, oid, text, timestamp };
    page();
  }

  // Attach to the existing component instance, including recycled nested replies.
  // A controller follows the host lifecycle without replacing methods or observing the document.
  const bound = new WeakSet();
  document.addEventListener(
    'bl-region-comment',
    (event) => {
      const host = event.composedPath()[0];
      if (host?.localName !== 'bili-comment-action-buttons-renderer' || bound.has(host)) return;
      bound.add(host);
      const update = () => {
        const tree = host.shadowRoot;
        const date = tree?.getElementById('pubdate');
        if (!date) return;
        const duplicate = tree.getElementById('location') || /IP\s*属地/i.test(date.textContent);
        const label = region(host.data?.reply_control?.location);
        mark(date, duplicate ? '' : label);
        if (label && String(host.data?.mid_str || host.data?.mid) === String(account?.uid || host.upMid))
          rememberReply(host.data, label);
      };
      if (typeof host.addController === 'function') host.addController({ hostUpdated: update });
      Promise.resolve(host.updateComplete).then(update, () => {});
    },
    true
  );

  // Only a public video identity crosses worlds. Reject stale state on SPA
  // transitions instead of falling through to the first part of another video.
  document.addEventListener('bl-read-media-id', () => {
    const state = document.getElementById('app')?.__vue__?.$store?.state || window.__INITIAL_STATE__;
    const video = state?.videoData;
    const id = location.pathname.match(/^\/video\/(BV\w+|av\d+)(?:\/|$)/)?.[1];
    const bvid = video?.bvid || state?.bvid;
    if (!/^BV[a-zA-Z0-9]{10}$/.test(bvid)) return;
    if (id ? id !== bvid && id !== 'av' + video?.aid : !location.pathname.startsWith('/list/')) return;
    if (state.bvid && state.bvid !== bvid) return;
    const p = Number(new URLSearchParams(location.search).get('p') || 1);
    if (!Number.isSafeInteger(p) || p < 1) return;
    const part = Array.isArray(video?.pages) ? video.pages.find((item) => item?.page === p) : null;
    const cid = String(state.cid || part?.cid || (p === 1 && video?.cid));
    if (!/^[1-9]\d{0,18}$/.test(cid) || (part && String(part.cid) !== cid) || (p > 1 && !part)) return;
    document.dispatchEvent(new CustomEvent('bl-media-id', { detail: bvid + ':' + cid }));
  });

  function page() {
    const app = document.getElementById('app');
    if (location.hostname === 'space.bilibili.com') {
      const uid = location.pathname.match(/^\/(\d+)(?:\/|$)/)?.[1];
      const owner = app?.__vue_app__?.config?.globalProperties?.$pinia?.state?.value?.global?.ownerInfo;
      mark(
        document.querySelector('.space-header .upinfo-detail__top'),
        uid && String(owner?.mid) === uid ? profile(owner) : ''
      );
      return;
    }
    const state = app?.__vue__?.$store?.state || window.__INITIAL_STATE__;
    const video = state?.videoData;
    const key = location.pathname.match(/^\/video\/(BV\w+|av\d+)/)?.[1];
    const matches = key && (key === video?.bvid || key === 'av' + video?.aid);
    const name = document.querySelector('.up-info__detail a.up-name');
    const uid = name?.href.match(/\/\/(?:space\.)?bilibili\.com\/(\d+)(?:[/?]|$)/)?.[1];
    const up = state?.upData;
    const owner = video?.owner;
    const valid = uid && matches && uid === String(owner?.mid);
    account = valid ? { uid } : null;
    const direct = valid && ((uid === String(up?.mid) && profile(up)) || profile(owner));
    const reply =
      valid && authorReply?.uid === uid && authorReply.oid === String(video.aid) ? authorReply : null;
    const row = name?.closest('.up-detail-top');
    mark(row, direct || reply?.text || '');
    if (reply && !direct && !reply.shared && name) {
      reply.shared = true;
      name.dispatchEvent(new CustomEvent('bl-author-reply', { bubbles: true, detail: reply.timestamp }));
    }
    mark(document.querySelector('.video-info-detail-list'), matches ? explicit(video) : '');
  }
  document.addEventListener(
    'bl-region-page',
    () => {
      let pending = false;
      let scope;
      const upgraded = (event) => {
        if (event.animationName === 'bl-region-ready') schedule();
      };
      function bindAuthor() {
        // Limit the animation listener to the author column on video pages.
        const target = document.querySelector('.up-panel-container') || document;
        if (scope === target) return;
        scope?.removeEventListener('animationstart', upgraded, true);
        scope = target;
        scope.addEventListener('animationstart', upgraded, true);
      }
      const schedule = () => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          bindAuthor();
          page();
        });
      };
      page();
      schedule();
      window.addEventListener('load', schedule, { once: true });
      window.addEventListener('pageshow', schedule);
      window.navigation?.addEventListener('currententrychange', schedule);
      document.addEventListener('loadedmetadata', schedule, true);
      document.addEventListener('DOMContentLoaded', schedule, { once: true });
      bindAuthor();
    },
    { once: true }
  );
})();
