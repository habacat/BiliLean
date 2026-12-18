// The guest response may contain a few more public threads than the two
// preview slots. Only render rows from that very response, using the site's
// own thread component. Leave requests, login state and paging untouched.
(() => {
  'use strict';
  if (document.contentType !== 'text/html') return;
  const tag = 'bili-comment-thread-renderer';
  const extra = '[data-bl-guest-reply]';
  const id = (row) => String(row?.rpid_str || row?.rpid || '');
  const snapshots = new WeakMap();
  let active = false;
  function show(host) {
    const root = host.shadowRoot;
    const batch = snapshots.get(host);
    const feed = root?.querySelector('#feed');
    const tip = root?.querySelector('#limit-mask > #limit-mask-tip');
    const sample = feed?.querySelector(`${tag}:not(${extra})`);
    if (
      !active ||
      !host.isConnected ||
      !batch?.rows ||
      !sample ||
      !tip?.textContent.includes('登录') ||
      String(host.oid) !== batch.oid ||
      host.mode !== batch.mode ||
      host.type !== 1
    ) {
      feed?.querySelectorAll(extra).forEach((e) => e.remove());
      return;
    }
    const existing = [...feed.querySelectorAll(`${tag}:not(${extra})`)];
    const seen = new Set(existing.map((t) => id(t.data)));
    // Avoid mixing a late result with a new video, a new sort or a
    // different preview. No server-provided reply or control is replaced.
    if (!batch.rows.some((row) => seen.has(id(row)))) {
      feed.querySelectorAll(extra).forEach((e) => e.remove());
      return;
    }
    const pending = batch.rows.filter((row) => !seen.has(id(row)));
    const previous = [...feed.querySelectorAll(extra)];
    if (previous.length === pending.length && previous.every((t, i) => t.data === pending[i])) return;
    previous.forEach((e) => e.remove());
    let index = existing.length;
    for (const data of pending) {
      const item = document.createElement(tag);
      item.setAttribute('data-bl-guest-reply', '');
      for (const key of [
        'oid',
        'type',
        'mode',
        'upMid',
        'theme',
        'spmPrefix',
        'contentFeatures',
        'actionConfig'
      ])
        item[key] = sample[key];
      item.idx = index++;
      item.data = data;
      item.visible = true;
      feed.append(item);
    }
  }
  function start() {
    if (!active) return;
    const remove = blWatchFetch((url) => {
      if (!/^(?:https:)?\/\/api\.bilibili\.com\/x\/v2\/reply\/wbi\/main\?/.test(url)) return;
      const oid = new URL(url, location.href).searchParams.get('oid');
      const host = document.querySelector('bili-comments');
      if (
        !host ||
        !oid ||
        host.type !== 1 ||
        String(host.oid) !== oid ||
        document.querySelector('.header-avatar-wrap .header-entry-mini')
      )
        return;
      if (!snapshots.has(host)) host.addController?.({ hostUpdated: () => show(host) });
      const batch = { oid, mode: host.mode };
      snapshots.set(host, batch);
      show(host);
      return async (response) => {
        if (!active || !response.ok || snapshots.get(host) !== batch) return;
        const body = await response.clone().json();
        const rows = body?.data?.replies;
        if (
          !active ||
          snapshots.get(host) !== batch ||
          body?.code !== 0 ||
          !body.data?.cursor?.is_end ||
          !Array.isArray(rows) ||
          rows.length > 20
        )
          return;
        const seen = new Set();
        batch.rows = rows.filter((row) => {
          const key = id(row);
          if (
            !/^[1-9]\d{0,19}$/.test(key) ||
            seen.has(key) ||
            String(row.oid) !== oid ||
            typeof row.content?.message !== 'string'
          )
            return false;
          seen.add(key);
          return true;
        });
        show(host);
      };
    });
    document.addEventListener(
      'bl-guest-stop',
      () => {
        remove();
        for (const host of document.querySelectorAll('bili-comments')) show(host);
      },
      { once: true }
    );
  }
  document.addEventListener(
    'bl-guest-stop',
    () => {
      active = false;
    },
    { once: true }
  );
  document.addEventListener(
    'bl-prepare-comments',
    () => {
      active = true;
      customElements.whenDefined('bili-comments').then(start);
    },
    { once: true }
  );
})();
