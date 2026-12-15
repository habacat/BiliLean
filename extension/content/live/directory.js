// Directory pages never create a media element. Thumbnails load on demand.
(() => {
  'use strict';
  const { node, link } = blCards;
  const { id, text, cover, area, action, message } = blLive;
  blStatic('liveDirectory', (_, prefs) => {
    const { shell, head, status } = blLive.layout(false);
    const parent = blPage.params.get('parentAreaId');
    const child = blPage.params.get('areaId');
    const byArea = id(parent);
    const title = node('h1', '', byArea ? '分区直播' : '正在直播');
    document.title = title.textContent;
    const refresh = action('换一批');
    const more = action('加载更多');
    const bar = node('div', 'bar live-bar');
    const categories = node('div', 'live-areas');
    categories.setAttribute('aria-label', '直播分区');
    const grid = node('main');
    const foot = node('div', 'pages');
    const tabs = node('div', 'live-tabs');
    const all = link('https://live.bilibili.com/', '推荐');
    if (!byArea) all.setAttribute('aria-current', 'page');
    categories.append(all);
    let page = 1,
      current,
      following = false,
      suggested = [],
      followed = [],
      hasNext = false;
    const channels = action('我的关注', 'category');
    channels.hidden = true;
    channels.setAttribute('aria-pressed', 'false');
    tabs.append(channels);
    bar.append(title, tabs, refresh);
    foot.append(more);
    foot.hidden = true;
    shell.append(head, categories, bar, grid, status, foot);
    blNavigation.mount(shell);
    const seen = new Set();
    const life = new AbortController();
    function mark(name) {
      if (!name) return;
      title.textContent = name;
      document.title = name + ' - 直播';
    }
    const shopping = (name) => /^(?:购物|电商|直播带货)$/.test(text(name));
    async function listAreas() {
      try {
        const rows = await blApi.live('room/v1/Area/getList', {}, life.signal);
        if (!Array.isArray(rows) || life.signal.aborted) return;
        for (const row of rows) {
          if (!id(row?.id) || !text(row.name)) continue;
          if (prefs.ads && shopping(row.name) && String(row.id) !== parent) continue;
          const a = link(area(row.id), row.name);
          if (String(row.id) === parent) {
            a.setAttribute('aria-current', 'page');
            const sub = Array.isArray(row.list) ? row.list.filter((s) => id(s?.id) && text(s.name)) : [];
            const chosen = sub.find((s) => String(s.id) === child);
            mark(chosen?.name || row.name);
            if (sub.length) {
              const select = node('select', 'duration-filter');
              select.setAttribute('aria-label', '直播子分区');
              select.add(new Option('全部' + row.name, '0'));
              for (const item of sub) select.add(new Option(item.name, item.id));
              select.value = String(chosen?.id || 0);
              select.onchange = () => location.assign(area(parent, select.value));
              tabs.append(select);
            }
          }
          categories.append(a);
        }
      } catch {
        // A missing area catalog must never block the actual room list.
      }
    }
    function cards(rows, recommendations = false) {
      const accepted = new Map();
      if (!Array.isArray(rows)) return [];
      for (const row of rows) {
        const room = row?.roomid ?? row?.room_id;
        if (
          !id(room) ||
          row.is_ad ||
          row.show_ad_icon ||
          row.ad_info ||
          (row.live_status != null && Number(row.live_status) !== 1) ||
          (recommendations &&
            prefs.ads &&
            [row.area_v2_parent_name, row.area_v2_name, row.area_name].some(shopping))
        )
          continue;
        if (!text(row.title) && !text(row.uname)) continue;
        const src = cover(row.cover) || cover(row.user_cover) || cover(row.keyframe);
        const watched = text(row.watched_show?.text_large);
        const viewers = Number(row.online);
        accepted.set(String(room), {
          room: String(room),
          name: text(row.uname),
          uid: row.uid,
          title: text(row.title) || text(row.uname),
          cover: src,
          area: text(row.area_v2_name) || text(row.area_name),
          count:
            watched ||
            (Number.isSafeInteger(viewers) && viewers > 0 ? viewers.toLocaleString('zh-CN') + ' 人气' : '')
        });
      }
      return [...accepted.values()];
    }
    function tile(row) {
      const box = node('article');
      const a = link('https://live.bilibili.com/' + row.room, '', true);
      a.title = row.title;
      const art = node('div', 'cover');
      if (row.cover) {
        const img = node('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = /[?@]/.test(row.cover) ? row.cover : row.cover + '@672w_378h_1c.webp';
        art.append(img);
      }
      if (row.count) art.append(node('span', 'duration', row.count));
      a.append(art, node('h3', '', row.title));
      const meta = node('div', 'meta');
      const label = row.name || '房间 ' + row.room;
      meta.append(
        id(row.uid) ? link('https://space.bilibili.com/' + row.uid, label, true) : node('span', '', label),
        node('span', '', row.area)
      );
      box.append(a, meta);
      return box;
    }
    function append(rows) {
      const fragment = document.createDocumentFragment();
      for (const row of rows) {
        if (seen.has(row.room)) continue;
        seen.add(row.room);
        fragment.append(tile(row));
      }
      grid.append(fragment);
    }
    function paint() {
      grid.replaceChildren();
      seen.clear();
      append(following ? followed : suggested);
      foot.hidden = following || !hasNext;
      channels.hidden = !followed.length;
      channels.setAttribute('aria-pressed', String(following));
      refresh.hidden = following;
      if (!byArea) mark(following ? '关注的直播' : '正在直播');
    }
    async function load(replace) {
      current?.abort();
      const ctrl = (current = new AbortController());
      const signal = AbortSignal.any([ctrl.signal, life.signal]);
      const n = replace && (!hasNext || !suggested.length) ? 1 : page;
      status.textContent = '正在读取直播…';
      grid.setAttribute('aria-busy', 'true');
      refresh.disabled = more.disabled = true;
      try {
        const data = byArea
          ? await blApi.live(
              'room/v3/area/getRoomList',
              {
                platform: 'web',
                parent_area_id: parent,
                area_id: id(child) ? child : 0,
                page: n,
                page_size: 20,
                sort_type: 'online'
              },
              signal
            )
          : await blApi.live('xlive/web-interface/v1/index/getListV2', { platform: 'web', page: n }, signal);
        if (signal.aborted) return;
        if (!Array.isArray(data.list)) throw new Error();
        const received = cards(data.list, !byArea);
        if (n === 1 && !byArea) received.unshift(...cards(data.recommend_room_list, true));
        if (!received.length && data.list.length) throw new Error();
        if (n === 1 && !byArea) followed = cards(data.my_idols?.list);
        const fresh = received.filter((v) => !seen.has(v.room));
        hasNext = received.length > 0 && (byArea ? n * 20 < Number(data.count) : !!Number(data.has_more));
        page = n + 1;
        if (replace || !suggested.length) {
          // A later batch may start with a room already in the previous one.
          if (received.length) suggested = n > 1 && fresh.length ? fresh : received;
          paint();
        } else {
          suggested.push(...fresh);
          append(fresh);
          foot.hidden = !hasNext;
        }
        status.textContent = !suggested.length
          ? '暂无正在直播的房间。'
          : !fresh.length
            ? '暂无更多新直播。'
            : '';
      } catch (error) {
        if (!signal.aborted) message(status, error, () => load(replace));
      } finally {
        if (ctrl === current) {
          grid.setAttribute('aria-busy', 'false');
          refresh.disabled = more.disabled = false;
        }
      }
    }
    channels.onclick = () => {
      current?.abort();
      following = !following;
      status.textContent = '';
      paint();
    };
    refresh.onclick = () => load(true);
    more.onclick = () => load(false);
    window.addEventListener(
      'pagehide',
      (e) => {
        if (!e.persisted) life.abort();
      },
      { once: true }
    );
    chrome.storage.onChanged.addListener((changes, scope) => {
      if (scope !== 'local' || (changes.enabled?.newValue !== false && changes.live?.newValue !== false))
        return;
      life.abort();
      refresh.hidden = channels.hidden = foot.hidden = true;
      status.replaceChildren(link(blLive.address('original'), '精简直播已关闭，打开原版直播'));
    });
    listAreas();
    load(true);
  });
})();
