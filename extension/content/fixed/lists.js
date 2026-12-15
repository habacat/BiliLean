// No native nodes or page globals. Every list has its own cursor contract.
(() => {
  'use strict';
  const { kind, params } = blPage;
  const names = new Map([
    ['popular', '热门'],
    ['later', '稍后再看'],
    ['uploads', '视频投稿'],
    ['favorites', '收藏夹'],
    ['dynamic', '动态']
  ]);
  if (!names.has(kind)) return;
  const { layout, mount } = blNavigation;
  const { node, link, card, archives, searchCards, safeURL } = blCards;
  const id = (n) => /^[1-9]\d{0,19}$/.test(n);
  const uid = location.pathname.split('/')[1];

  function post(row, prefs) {
    if (!id(row?.id_str) || !row?.modules) return;
    if (
      prefs.blockGoodsFeed &&
      [row, row.orig].some((r) => r?.modules?.module_dynamic?.additional?.type === 'ADDITIONAL_TYPE_GOODS')
    )
      return;
    const source = row.modules.module_dynamic;
    const author = row.modules.module_author;
    const original = row.orig?.modules?.module_dynamic;
    const major = source?.major || original?.major;
    const video = major?.archive;
    const title = [source?.desc?.text, original?.desc?.text, video?.title || major?.article?.title]
      .filter((s) => typeof s === 'string' && s.trim())
      .join('　');
    const pic = video?.cover || major?.draw?.items?.[0]?.src || major?.article?.covers?.[0];
    const url = /^BV\w+$/.test(video?.bvid)
      ? 'https://www.bilibili.com/video/' + video.bvid + '/'
      : 'https://t.bilibili.com/' + row.id_str;
    return {
      url,
      title: title || '查看动态',
      author: author?.name,
      date: author?.pub_time,
      space: id(author?.mid) ? 'https://space.bilibili.com/' + author.mid : '',
      duration: video?.duration_text,
      cover: safeURL(String(pic || '').replace(/^http:/, 'https:'), /^i\d+\.hdslb\.com$/, /^\/bfs\//)
    };
  }

  blStatic(kind, (_, prefs) => {
    const url = new URL(location.href);
    url.searchParams.set('bl_original', '1');
    const name = names.get(kind);
    const { shell, head, status } = layout(url.href, '原版' + (kind === 'uploads' ? '空间' : name));
    document.title = name;
    const bar = node('div', 'bar fixed-list-bar');
    const title = node('h1', '', name);
    const grid = node('main');
    const foot = node('div', 'pages');
    const more = node('button', 'refresh', '加载更多');
    const folders = node('select', 'duration-filter');
    folders.setAttribute('aria-label', '选择收藏夹');
    const note = node('p', 'list-note');
    bar.append(title);
    foot.append(more);
    shell.append(head, bar, note, grid, status, foot);
    mount(shell);
    let page = 1,
      offset = '',
      request,
      profile,
      fallback = false;
    const seen = new Set();
    const rows = (items) => [...archives(items).values()];
    async function read(signal) {
      const get = (path, query) => blApi.get(path, query, signal);
      if (kind === 'popular') {
        const data = await get('web-interface/popular', { pn: page, ps: 20 });
        if (!Array.isArray(data.list)) throw new Error();
        return [rows(data.list), !data.no_more && data.list.length >= 20];
      }
      if (kind === 'later') {
        const data = await get('v2/history/toview/web');
        const items = Array.isArray(data) ? data : data.list || data.items;
        if (!Array.isArray(items)) throw new Error();
        const cards = [];
        for (const video of items) {
          const item = rows([video])[0];
          if (!item) continue;
          const target = new URL(item.url);
          const watched = Number(video.progress);
          const part = video.pages?.find?.((p) => p.cid === video.cid);
          if (part?.page > 1 && id(part.page)) target.searchParams.set('p', part.page);
          if (watched > 0 && watched < (part?.duration || video.duration))
            target.searchParams.set('t', Math.floor(watched));
          cards.push({ ...item, url: target.href });
        }
        return [cards, false];
      }
      if (kind === 'dynamic') {
        const data = await get('polymer/web-dynamic/v1/feed/all', { type: 'all', offset });
        if (!Array.isArray(data.items)) throw new Error();
        const next = String(data.offset || '');
        return [
          data.items.map((r) => post(r, prefs)).filter(Boolean),
          !!data.has_more && !!next && next !== offset,
          next
        ];
      }
      if (!id(uid)) throw new Error();
      if (kind === 'favorites') {
        if (!folders.length) {
          const data = await get('v3/fav/folder/created/list-all', { up_mid: uid });
          const choices = data.list?.filter((item) => id(item?.id));
          if (!choices?.length) return [[], false];
          folders.replaceChildren(...choices.map((item) => new Option(item.title, item.id)));
          if (choices.some((item) => String(item.id) === params.get('fid')))
            folders.value = params.get('fid');
          bar.append(folders);
        }
        const data = await get('v3/fav/resource/list', {
          media_id: folders.value,
          pn: page,
          ps: 20,
          platform: 'web'
        });
        if (!Array.isArray(data.medias) && data.medias !== null) throw new Error();
        return [
          rows(
            (data.medias || []).map((v) => ({
              ...v,
              bvid: v?.bvid || v?.bv_id,
              owner: v?.upper,
              stat: { view: v?.cnt_info?.play }
            }))
          ),
          !!data.has_more
        ];
      }
      // Only display the requested user's uploads. Search is labelled and
      // matched by UID, even when two accounts have the same display name.
      if (!fallback) {
        try {
          const data = await get('space/wbi/arc/search', { mid: uid, pn: page, ps: 30, order: 'pubdate' });
          const list = data.list?.vlist;
          if (!Array.isArray(list)) throw new Error();
          const verified = list.filter((v) => String(v?.mid) === uid);
          if (list.length && !verified.length) throw new Error();
          title.textContent = (verified[0]?.author || 'UID ' + uid) + '的投稿';
          document.title = title.textContent;
          return [rows(verified), page * 30 < data.page?.count];
        } catch (e) {
          if (signal.aborted || page !== 1 || e.message === 'login') throw e;
          fallback = true;
        }
      }
      profile ??= (await get('web-interface/card', { mid: uid })).card;
      if (String(profile?.mid) !== uid || typeof profile.name !== 'string' || !profile.name.trim())
        throw new Error();
      title.textContent = profile.name + '的投稿';
      document.title = title.textContent;
      note.textContent = '投稿接口暂不可用，仅显示站内搜索中 UID 匹配的作品，可能不全。';
      const result = await blApi.search(profile.name, page, 'totalrank', '0', signal);
      const matches = result.result.filter((v) => String(v?.mid) === uid);
      return [[...searchCards(matches).values()], page < result.numPages];
    }
    async function load() {
      request?.abort();
      const ctrl = (request = new AbortController());
      more.disabled = true;
      status.textContent = '正在加载…';
      grid.setAttribute('aria-busy', 'true');
      try {
        const [items, next, after] = await read(ctrl.signal);
        if (ctrl.signal.aborted) return;
        const before = seen.size;
        const fragment = document.createDocumentFragment();
        for (const item of items) {
          const key = item.url || item.path;
          if (seen.has(key)) continue;
          seen.add(key);
          fragment.append(card(item));
        }
        grid.append(fragment);
        page++;
        if (after) offset = after;
        status.textContent = before === seen.size ? '本页没有可显示的内容。' : '';
        more.textContent = '加载更多';
        foot.hidden = !next;
      } catch (error) {
        if (ctrl.signal.aborted) return;
        status.replaceChildren(blApi.explain(error), link(url.href, '打开原版'));
        more.textContent = '重试';
        foot.hidden = false;
      } finally {
        if (ctrl === request) {
          grid.setAttribute('aria-busy', 'false');
          more.disabled = false;
        }
      }
    }
    folders.onchange = () => {
      const target = new URL(location.href);
      target.searchParams.set('fid', folders.value);
      location.assign(target.href);
    };
    more.onclick = () => load();
    load();
  });
})();
