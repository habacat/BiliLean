const blNavigation = (() => {
  'use strict';
  const { node, link, safeURL, videoTarget, historyItem, clock } = blCards;
  // One transient panel outside the horizontally scrolling nav. No data or
  // images are requested until the pointer settles on a trigger.
  function previews(head, nav, entries, closeSuggestions) {
    const panel = node('section', 'bl-preview');
    panel.id = 'bl-preview';
    panel.hidden = true;
    const box = node('div', 'preview-box'),
      top = node('div', 'preview-top');
    const title = node('strong'),
      all = link('', '查看全部');
    const folders = node('select', 'preview-folders');
    folders.setAttribute('aria-label', '切换收藏夹');
    const list = node('div', 'preview-items');
    list.setAttribute('aria-live', 'polite');
    top.append(title, folders, all);
    box.append(top, list);
    panel.append(box);
    head.append(panel);
    const cache = new Map();
    const paths = {
      动态: 'polymer/web-dynamic/v1/feed/nav?offset=&update_baseline=',
      热门: 'web-interface/popular?pn=1&ps=10',
      历史: 'web-interface/history/cursor?ps=10&type=all',
      稍后再看: 'v2/history/toview/web',
      收藏: 'v3/fav/folder/list4navigate'
    };
    let active, opening, closing, request;
    const login = new Error('login');
    const validId = (v) => /^[1-9]\d{0,19}$/.test(String(v));
    async function api(path, signal) {
      const saved = cache.get(path);
      if (saved && saved.until > Date.now()) return saved.data;
      const response = await fetch('https://api.bilibili.com/x/' + path, {
        credentials: 'include',
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(7500)])
      });
      if (!response.ok) throw new Error();
      const { code, data } = await response.json();
      if (code === -101) throw login;
      if (code !== 0) throw new Error();
      signal.throwIfAborted();
      if (cache.size >= 12) cache.delete(cache.keys().next().value);
      cache.set(path, { data, until: Date.now() + 20000 });
      return data;
    }
    async function collection(signal) {
      const user = await api('web-interface/nav', signal);
      if (!user?.isLogin || !validId(user.mid)) throw login;
      return 'https://space.bilibili.com/' + user.mid + '/favlist';
    }
    function previewRow(v, index) {
      const a = link(v.url, '', true);
      a.className = 'preview-row';
      a.title = v.title;
      const art = node('span', 'preview-art');
      if (v.cover) {
        const img = node('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.alt = '';
        const imageURL = new URL(v.cover);
        imageURL.pathname = imageURL.pathname.split('@')[0] + '@208w_118h_1c.webp';
        img.src = imageURL.href;
        art.append(img);
      }
      if (v.duration) art.append(node('small', '', v.duration));
      if (v.percent > 0) {
        const bar = node('progress', 'watch-progress');
        bar.max = 100;
        bar.value = v.percent;
        bar.setAttribute('aria-label', '观看进度');
        art.append(bar);
      }
      if (active.textContent === '热门') art.append(node('b', '', String(index + 1)));
      const detail = node('span', 'preview-copy');
      detail.append(
        node('span', 'preview-title', v.title),
        node('small', '', [v.author, v.date].filter(Boolean).join('　'))
      );
      a.append(art, detail);
      return a;
    }
    function entry(row, type) {
      if (type === '历史') return historyItem(row);
      const id = row.bvid || row.bv_id || row.bvId;
      const aid = row.aid || (type === '收藏' && Number(row.type) === 2 && row.id);
      let url = /^BV\w+$/.test(id)
        ? videoTarget(id, row.jump_url || row.link || row.uri)
        : safeURL(
            String(row.jump_url || row.link || row.uri || '').replace(/^http:/, 'https:'),
            /^(www|t|live)\.bilibili\.com$/,
            /^\/(?:video\/|bangumi\/play\/|read\/|opus\/|cheese\/play\/|\d+)/
          );
      if (!url && validId(aid)) url = 'https://www.bilibili.com/video/av' + aid + '/';
      if (!url && type === '动态' && validId(row.id_str)) url = 'https://t.bilibili.com/' + row.id_str;
      if (!url || !row.title) return null;
      const cover = safeURL(
        String(row.pic || row.cover?.url || row.cover || '').replace(/^http:/, 'https:'),
        /^i\d+\.hdslb\.com$/,
        /^\/bfs\//
      );
      const views = Number(row.stat?.view);
      const date =
        type === '热门' && views > 0
          ? (views >= 10000 ? (views / 10000).toFixed(1) + '万' : views) + '播放'
          : row.pub_time || row.publish_time || '';
      return {
        title: row.title,
        url,
        cover,
        author: row.author?.name || row.upper?.name || row.owner?.name,
        duration: Number(row.duration) > 0 ? clock(row.duration) : '',
        date: typeof date === 'string' ? date : ''
      };
    }
    function position() {
      if (!active) return;
      const r = active.getBoundingClientRect(),
        h = head.getBoundingClientRect();
      const width = Math.min(368, document.documentElement.clientWidth - 24);
      const x = Math.max(12, Math.min(r.right - width, document.documentElement.clientWidth - width - 12));
      panel.style.left = x - h.left + 'px';
      panel.style.top = r.bottom - h.top + 'px';
      panel.style.width = width + 'px';
      box.style.maxHeight = Math.max(0, innerHeight - r.bottom - 22) + 'px';
    }
    function close() {
      clearTimeout(opening);
      clearTimeout(closing);
      request?.abort();
      request = null;
      active?.setAttribute('aria-expanded', 'false');
      active = null;
      panel.hidden = true;
      list.replaceChildren();
      folders.replaceChildren();
    }
    function leave() {
      clearTimeout(opening);
      clearTimeout(closing);
      closing = setTimeout(close, 160);
    }
    async function load(folder) {
      request?.abort();
      const ctrl = (request = new AbortController()),
        signal = ctrl.signal;
      const type = active.textContent;
      const message = (text) => list.replaceChildren(node('p', 'preview-note', text));
      message('正在加载…');
      list.scrollTop = 0;
      try {
        let data;
        if (type === '收藏') {
          if (!folder) {
            const [dest, result] = await Promise.all([collection(signal), api(paths[type], signal)]);
            if (signal.aborted) return;
            all.href = dest;
            all.hidden = false;
            const groups = (result?.[0]?.mediaListResponse?.list || result?.list || []).filter((g) =>
              validId(g.id)
            );
            if (!groups.length) return message('暂无收藏夹');
            folders.replaceChildren(
              ...groups.map((g) => new Option(g.title + ' (' + (g.media_count || 0) + ')', g.id))
            );
            folders.hidden = false;
            folder = folders.value;
          }
          if (!validId(folder)) throw new Error();
          const dest = new URL(all.href);
          dest.searchParams.set('fid', folder);
          all.href = dest.href;
          data = await api('v3/fav/resource/list4navigate?platform=web&media_id=' + folder, signal);
        } else data = await api(paths[type], signal);
        if (signal.aborted) return;
        const rows = Array.isArray(data) ? data : data?.items || data?.list || data?.medias || [];
        const items = rows
          .slice(0, 20)
          .map((r) => entry(r, type))
          .filter(Boolean)
          .slice(0, 10);
        if (items.length) list.replaceChildren(...items.map(previewRow));
        else if (rows.length) throw new Error();
        else
          message(
            type === '收藏'
              ? '这个收藏夹还没有内容'
              : type === '稍后再看'
                ? '稍后再看列表为空'
                : '暂无' + type + '内容'
          );
      } catch (e) {
        if (signal.aborted) return;
        if (e === login) {
          message('登录后可查看' + type);
          const a = link('https://www.bilibili.com/?bl_original=1', '去 B 站登录');
          a.className = 'preview-action';
          list.append(a);
        } else {
          message('暂时无法加载' + type);
          const retry = node('button', 'preview-action', '重试');
          retry.onclick = () => load(folder);
          list.append(retry);
        }
      }
    }
    function open(el) {
      clearTimeout(opening);
      clearTimeout(closing);
      if (active === el) return;
      closeSuggestions();
      close();
      active = el;
      el.setAttribute('aria-expanded', 'true');
      title.textContent = el.textContent;
      panel.setAttribute('aria-label', el.textContent + '预览');
      folders.hidden = true;
      all.hidden = !el.href;
      all.href = el.href || '';
      position();
      panel.hidden = false;
      load();
    }
    for (const el of entries) {
      el.setAttribute('aria-controls', panel.id);
      el.setAttribute('aria-expanded', 'false');
      el.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'touch') return;
        clearTimeout(opening);
        clearTimeout(closing);
        opening = setTimeout(() => open(el), 120);
      });
      el.addEventListener('pointerleave', leave);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          open(el);
          panel.tabIndex = -1;
          panel.focus({ preventScroll: true });
        }
      });
    }
    folders.onchange = () => load(folders.value);
    panel.onpointerenter = () => {
      clearTimeout(closing);
      clearTimeout(opening);
    };
    panel.onpointerleave = leave;
    panel.onfocusin = () => clearTimeout(closing);
    head.addEventListener('input', (e) => {
      if (e.target.matches('input[type=search]')) close();
    });
    head.addEventListener('focusout', (e) => {
      if (active && e.relatedTarget && !panel.contains(e.relatedTarget) && e.relatedTarget !== active)
        close();
    });
    document.addEventListener('keydown', (e) => {
      if (active && e.key === 'Escape') {
        if (panel.contains(document.activeElement)) active.focus({ preventScroll: true });
        close();
      }
    });
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!panel.contains(e.target) && !nav.contains(e.target)) close();
      },
      { passive: true }
    );
    nav.addEventListener('scroll', position, { passive: true });
    window.addEventListener('resize', position);
    window.addEventListener('pagehide', () => {
      close();
      cache.clear();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        close();
        cache.clear();
      }
    });
    return collection;
  }

  function searchForm(history = false) {
    const form = node('form', 'bl-search');
    form.setAttribute('role', 'search');
    const input = node('input');
    input.type = 'search';
    input.placeholder = history ? '搜索观看记录' : '搜索视频、UP 主或番剧';
    input.setAttribute('aria-label', history ? input.placeholder : '搜索哔哩哔哩');
    if (!history) {
      form.action = 'https://search.bilibili.com/all';
      input.name = 'keyword';
      input.required = true;
    }
    const button = node('button', 'bl-submit');
    button.type = 'submit';
    button.title = history ? '查找' : '搜索';
    button.setAttribute('aria-label', button.title);
    form.append(input, button);
    return { form, input };
  }
  const icons = {
    dynamic: 'M12 12C5 13 4 7 7 4s6-1 5 8c-1-7 5-8 8-5s1 6-8 5c7-1 8 5 5 8s-6 1-5-8c1 7-5 8-8 5s-1-6 8-5Z',
    popular: 'M12 2c2 6-6 7-4 12-2-1-3-3-3-5-5 9 4 15 11 12 7-3 6-10 1-15 0 3-1 4-2 5 1-4-1-7-3-9Z',
    history: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
    later: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4ZM10 8l6 4-6 4Z',
    fav: 'M12 2.8l3.1 6.1 6.7 1-4.9 4.8 1.2 6.7-6.1-3.2-6.1 3.2 1.2-6.7-4.9-4.8 6.7-1Z',
    live: 'M8 2l4 4 4-4M5 6h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM8 11v3m8-3v3',
    layout: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    batches: 'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
    filter:
      'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    refresh: 'M20.5 10a8.5 8.5 0 0 0-14.8-4L3 9m0-5v5h5M3.5 14a8.5 8.5 0 0 0 14.8 4l2.7-3m0 5v-5h-5',
    back: 'M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2'
  };
  function icon(key) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', icons[key]);
    svg.append(path);
    return svg;
  }
  function decorateEntry(el, key) {
    el.dataset.blNav = key;
    el.prepend(icon(key));
  }
  function layout(original, label) {
    const shell = node('div');
    shell.id = 'bl-home';
    const head = node('header');
    const brand = link('https://www.bilibili.com/', '');
    brand.className = 'brand';
    brand.title = '哔哩哔哩首页';
    brand.setAttribute('aria-label', brand.title);
    const { form, input } = searchForm();
    const nav = node('nav');
    const status = node('span', 'status');
    status.setAttribute('role', 'status');
    const compact = blPage.kind === 'liveRoom' || blPage.kind === 'liveDirectory';
    if (!compact) {
      for (const [name, url, icon] of [
        ['动态', 'https://t.bilibili.com/', 'dynamic'],
        ['热门', '/v/popular/all', 'popular'],
        ['历史', '/history', 'history'],
        ['稍后再看', '/list/watchlater', 'later']
      ]) {
        const entry = link(new URL(url, 'https://www.bilibili.com/').href, name);
        decorateEntry(entry, icon);
        nav.append(entry);
      }
      const favorites = node('button', 'favorites', '收藏');
      decorateEntry(favorites, 'fav');
      nav.append(favorites);
      const closeSuggestions = blSearchSuggestions(form, input);
      const collection = previews(head, nav, [...nav.children], closeSuggestions);
      favorites.addEventListener('click', async () => {
        favorites.disabled = true;
        try {
          location.assign(await collection(new AbortController().signal));
        } catch {
          status.textContent = '请在原版首页登录后打开收藏。';
        } finally {
          favorites.disabled = false;
        }
      });
    }
    nav.append(link(original, label));
    const toggle = node('select', 'theme');
    toggle.id = 'bl-theme';
    toggle.setAttribute('aria-label', '页面外观');
    for (const [value, text] of Object.entries({ day: '日间', night: '夜间', gray: '灰度' })) {
      toggle.add(new Option(text, value));
    }
    toggle.addEventListener('change', async () => {
      toggle.disabled = true;
      try {
        const ok = await blMessage({ type: 'theme', theme: toggle.value });
        if (!ok) throw new Error();
      } catch {
        toggle.value = blPage.theme;
        status.textContent = '切换失败，请刷新页面。';
      } finally {
        toggle.disabled = false;
      }
    });
    head.append(brand, form, nav, toggle);
    const live = link('https://live.bilibili.com/', '直播');
    live.className = 'bl-live-link';
    if (!compact) decorateEntry(live, 'live');
    nav.prepend(live);
    return { shell, head, input, status };
  }
  // Native anchors keep Enter, Ctrl+Enter, link menus and deferred tabs intact.
  // Use card geometry so the two-row feature tile and compact lists work alike.
  function gridKeys(shell, prefs) {
    const grid = shell.querySelector('main');
    const search = shell.querySelector('header input[type=search]');
    let enabled = prefs.keys;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.keys) enabled = changes.keys.newValue !== false;
    });
    document.addEventListener('keydown', (event) => {
      if (
        !enabled ||
        !document.documentElement.dataset.blTheme ||
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey ||
        shell.querySelector('.bl-preview:not([hidden])')
      )
        return;
      const target = event.target;
      const item = target.matches('main > article > a') ? target.parentElement : null;
      if (!item && target !== document.body && target !== document.documentElement) return;
      const key = event.key;
      if (key === '/') {
        event.preventDefault();
        search.focus();
        search.select();
        return;
      }
      if (item && key === 'Escape') return target.blur();
      if (!['j', 'k'].includes(key) && !(item && /^Arrow(Left|Right|Up|Down)$/.test(key))) return;
      if (!grid) return;
      const cards = [...grid.querySelectorAll(':scope > article:has(>a:first-child)')];
      if (!cards.length) return;
      let next;
      if (!item) {
        const visible = cards.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.bottom > 0 && r.top < innerHeight;
        });
        next = (visible.length ? visible : cards).at(key === 'j' ? 0 : -1);
      } else if (key === 'j' || key === 'k') {
        next = cards[cards.indexOf(item) + (key === 'j' ? 1 : -1)];
      } else {
        const vertical = key === 'ArrowUp' || key === 'ArrowDown';
        const forward = key === 'ArrowRight' || key === 'ArrowDown';
        const [start, end, side, far] = vertical
          ? ['top', 'bottom', 'left', 'right']
          : ['left', 'right', 'top', 'bottom'];
        const r = item.getBoundingClientRect();
        let best = Infinity;
        for (const el of cards) {
          const box = el.getBoundingClientRect();
          const gap = forward ? box[start] - r[end] : r[start] - box[end];
          if (gap < -1 || box[side] >= r[far] || box[far] <= r[side]) continue;
          const distance = gap + Math.abs(box[side] - r[side]);
          if (distance < best) {
            best = distance;
            next = el;
          }
        }
      }
      event.preventDefault();
      if (!next) return;
      next.firstElementChild.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  function mount(shell) {
    document.body.replaceChildren(shell);
    document.documentElement.dataset.blHome = '';
    blPage.applyTheme(document.documentElement, blPage.theme);
    if (!['watch', 'liveRoom'].includes(blPage.kind))
      blPage.settings.then((prefs) => gridKeys(shell, prefs)).catch(blReport);
  }
  return Object.freeze({ layout, mount, searchForm, icon });
})();
