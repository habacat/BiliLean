(() => {
  'use strict';
  const { layout, mount } = blNavigation;
  const { node, link, card, videos, searchCards, clock, safeURL } = blCards;
  const devices = new Map([
    ['web', '电脑端'],
    ['android', '安卓手机'],
    ['iphone', 'iPhone'],
    ['android_hd', '安卓平板'],
    ['ipad', 'iPad']
  ]);
  function mobileCards(rows) {
    const batch = new Map();
    for (const row of rows) {
      if (!row || !/^[1-9]\d{0,17}$/.test(row.aid) || typeof row.title !== 'string' || !row.title.trim())
        continue;
      const path = '/video/av' + row.aid;
      const cover = safeURL(
        String(row.pic || '').replace(/^http:/, 'https:'),
        /^i\d+\.hdslb\.com$/,
        /^\/bfs\//
      );
      batch.set(path, {
        path,
        title: row.title.trim(),
        duration: row.duration > 0 ? clock(row.duration) : '',
        author: row.author,
        space: /^[1-9]\d*$/.test(row.mid) ? 'https://space.bilibili.com/' + row.mid : '',
        views: row.views,
        cover: cover && !/[@?]/.test(cover) ? cover + '@672w_378h_1c.webp' : cover
      });
    }
    return batch;
  }
  async function extraDesktopCards(index, signal) {
    const url = new URL('https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd');
    url.search = new URLSearchParams({ fresh_type: 3, ps: 20, fresh_idx: index, fresh_idx_1h: index });
    const res = await fetch(url, { credentials: 'include', cache: 'no-store', signal });
    if (!res.ok) throw new Error();
    const { code, data } = await res.json();
    if (code !== 0 || !Array.isArray(data?.item)) throw new Error();
    return searchCards(
      data.item
        .filter((v) => v?.goto === 'av' && !v.ad_info && !v.business_info && !v.is_ad)
        .map((v) => ({
          type: 'video',
          bvid: v.bvid,
          title: v.title,
          pic: v.pic,
          author: v.owner?.name,
          mid: v.owner?.mid,
          play: v.stat?.view,
          duration: v.duration > 0 ? clock(v.duration) : '',
          pubdate: v.pubdate
        }))
    );
  }

  async function desktopBatch(index, refresh, signal) {
    if (index === 1 && refresh) {
      const res = await fetch('/', { cache: 'no-store', signal });
      if (!res.ok) throw new Error();
      const source = node('template');
      source.innerHTML = await res.text();
      const rows = videos(source.content);
      if (rows.size) return rows;
    }
    return extraDesktopCards(index, signal);
  }

  const homeLayouts = new Map([
    ['standard', '标准网格'],
    ['compact', '紧凑网格'],
    ['large', '大图网格'],
    ['focus', '焦点精选'],
    ['wall', '封面墙'],
    ['double', '双栏列表'],
    ['single', '单栏列表'],
    ['text', '纯文字']
  ]);
  function renderHome(initial, preferred, batches, mode) {
    if (!homeLayouts.has(mode)) mode = 'standard';
    if (!devices.has(preferred)) preferred = 'web';
    if (![1, 2, 3].includes(batches)) batches = 1;
    const { shell, head, status } = layout('/?bl_original=1', '原版首页');
    const bar = node('div', 'bar recommend-bar');
    const controls = node('div', 'device-switch');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '推荐来源');
    const next = node('button', 'refresh', '换一批');
    const tools = node('div', 'feed-tools');
    const layoutLabel = node('label', 'feed-layout');
    layoutLabel.append(node('span', '', '版式'));
    const view = node('select');
    view.id = 'bl-layout';
    view.setAttribute('aria-label', '推荐版式');
    for (const [key, label] of homeLayouts) view.add(new Option(label, key));
    view.value = mode;
    layoutLabel.append(view);
    const count = node('label', 'feed-count');
    count.append(node('span', '', '批数'));
    const input = node('select');
    input.id = 'bl-batches';
    input.setAttribute('aria-label', '推荐批数');
    for (const n of [1, 2, 3]) input.add(new Option(n + ' 批', String(n)));
    input.value = String(batches);
    count.append(input);
    const grid = node('main');
    grid.dataset.layout = mode;
    view.onchange = () => {
      mode = view.value;
      grid.dataset.layout = mode;
      if (mode !== 'text') {
        for (const img of grid.querySelectorAll('img[data-cover]')) {
          img.src = img.dataset.cover;
          delete img.dataset.cover;
        }
      }
      blStore({ feedLayout: mode }).catch(blReport);
    };
    // Keep arrival order for display and the request index for retries.
    // A duplicate-only response still counts as one batch.
    const cache = new Map([['web', { parts: new Map(initial.size ? [[1, initial]] : []), cursor: 0 }]]);
    let active = 'web',
      pending,
      seq = 0;
    let visibleCards = new Map();
    for (const [key, label] of devices) {
      const button = node('button', '', label);
      button.dataset.device = key;
      button.onclick = () => select(key);
      controls.append(button);
    }
    function indicate(key) {
      for (const button of controls.children) {
        button.setAttribute('aria-pressed', String(button.dataset.device === key));
      }
    }
    function merged(batch) {
      const rows = new Map();
      for (const part of [...batch.parts.values()].slice(0, batches)) {
        for (const [id, v] of part) if (!rows.has(id)) rows.set(id, v);
      }
      return rows;
    }
    function display(key, batch) {
      active = key;
      indicate(key);
      const rows = merged(batch);
      grid.dataset.device = key;
      grid.dataset.batches = String(Math.min(batches, batch.parts.size));
      const nextCards = new Map();
      for (const row of rows.values()) {
        nextCards.set(row, visibleCards.get(row) || card(row, mode !== 'text'));
      }
      // Appending subsequent batches leaves already painted covers in place.
      let last = null;
      for (const el of nextCards.values()) {
        const at = last ? last.nextElementSibling : grid.firstElementChild;
        if (el !== at) grid.insertBefore(el, at);
        last = el;
      }
      while (grid.lastElementChild && grid.lastElementChild !== last) grid.lastElementChild.remove();
      visibleCards = nextCards;
      if (!rows.size) grid.append(link('/?bl_original=1', '打开原版首页继续 →'));
    }
    async function select(key, refresh = false) {
      const run = ++seq;
      pending?.abort();
      const ctrl = (pending = new AbortController());
      const previous = cache.get(key);
      const batch =
        refresh || !previous
          ? { parts: new Map(), cursor: 0 }
          : { parts: new Map(previous.parts), cursor: previous.cursor };
      indicate(key);
      next.disabled = true;
      grid.setAttribute('aria-busy', 'true');
      status.textContent = '正在加载' + devices.get(key) + '推荐…';
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]);
      function show() {
        cache.set(key, batch);
        display(key, batch);
        next.disabled = false;
        status.textContent = '';
      }
      if (batch.parts.size) show();
      if (key === 'web') {
        // Desktop pages are independent. Paint each successful result immediately;
        // only the final status waits for the slowest request.
        const requests = [];
        for (let index = 1; batch.parts.size + requests.length < batches; index++) {
          if (batch.parts.has(index)) continue;
          requests.push(
            desktopBatch(index, refresh, signal).then((rows) => {
              if (run !== seq || signal.aborted || !rows.size) return;
              batch.parts.set(index, rows);
              show();
            })
          );
        }
        await Promise.allSettled(requests);
      } else {
        // App feeds require the cursor from the preceding response.
        while (batch.parts.size < batches && !signal.aborted) {
          if (batch.parts.size && !batch.cursor) break;
          const result = await blMessage({
            type: 'deviceFeed',
            device: key,
            refresh,
            cursor: batch.cursor
          }).catch(() => null);
          if (run !== seq) return;
          if (signal.aborted || !Array.isArray(result?.rows)) break;
          const rows = mobileCards(result.rows);
          if (!rows.size) break;
          batch.parts.set(batch.parts.size + 1, rows);
          batch.cursor = result.cursor;
          show();
        }
      }
      if (run !== seq) return;
      pending = null;
      next.disabled = false;
      grid.setAttribute('aria-busy', 'false');
      if (!batch.parts.size) {
        display(active, cache.get(active));
        status.textContent = blConnected()
          ? devices.get(key) +
            '推荐暂不可用，' +
            (cache.get(active).parts.size ? '保留' + devices.get(active) + '列表。' : '请重试。')
          : '扩展已更新，请刷新页面。';
        return;
      }
      const old = refresh && previous ? merged(previous) : null;
      const repeated = old?.size && [...merged(batch).keys()].every((id) => old.has(id));
      status.textContent =
        batch.parts.size < batches
          ? '本次仅加载 ' + batch.parts.size + ' 批'
          : repeated
            ? '暂时没有新推荐，稍后再试。'
            : '';
      if (preferred !== key) {
        preferred = key;
        const saved = await blStore({ feedDevice: key }).catch(() => false);
        if (!saved && run === seq) status.textContent = '本次已切换，刷新页面后可保存偏好。';
      }
    }
    input.onchange = () => {
      batches = Number(input.value);
      blStore({ feedBatches: batches }).catch(blReport);
      select(controls.querySelector('[aria-pressed=true]')?.dataset.device || active);
    };
    next.onclick = () => select(active, true);
    tools.append(layoutLabel, count, next);
    bar.append(node('h1', '', '推荐视频'), controls, tools, status);
    shell.append(head, bar, grid);
    mount(shell);
    if (preferred === 'web' && initial.size) display('web', cache.get('web'));
    if (preferred !== 'web' || !initial.size || batches > 1) select(preferred);
  }

  blStatic('home', (source, prefs) =>
    renderHome(videos(source), prefs.feedDevice, prefs.feedBatches, prefs.feedLayout)
  );
})();
