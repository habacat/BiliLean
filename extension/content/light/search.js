(() => {
  'use strict';
  const { layout, mount } = blNavigation;
  const { node, link, card, videos, searchCards } = blCards;
  const { params } = blPage;
  function aggregate(all, page) {
    if (all?.page !== page || !Array.isArray(all.result)) return null;
    const videos = all.result.find((r) => r?.result_type === 'video')?.data;
    return { numPages: all.numPages, aggregate: all, result: videos };
  }
  // Bilibili serializes later pages as a literal with a table of repeated values.
  // Decode data tokens only. Never execute inline JavaScript from the response.
  function searchData(source, page, combined) {
    const code = [...source.querySelectorAll('script')].find((s) =>
      s.textContent.startsWith('window.__pinia=')
    )?.textContent;
    if (!code || code.length > 3000000) return null;
    const head = /^window\.__pinia=\(function\(([\w$,]+)\)\{return /.exec(code);
    const end = code.lastIndexOf('}(');
    if (!head || end < head[0].length || !code.endsWith('))')) return null;
    const tokens = /"(?:[^"\\]|\\.)*"|void 0|[a-zA-Z_$][\w$]*/g;
    const args = code.slice(end + 2, -2).replace(tokens, (t) => (t === 'void 0' ? 'null' : t));
    const values = JSON.parse('[' + args + ']');
    const table = new Map(head[1].split(',').map((name, i) => [name, JSON.stringify(values[i])]));
    const raw = code.slice(head[0].length, end);
    let remaining = 6000000;
    const literal = raw.replace(tokens, (t, index) => {
      if (t.startsWith('"')) return t;
      if (raw[index + t.length] === ':') return JSON.stringify(t);
      if (t === 'void 0') return 'null';
      if (table.has(t)) {
        const token = table.get(t);
        remaining -= token.length;
        if (remaining < 0) throw new Error('Search data too large');
        return token;
      }
      return t;
    });
    const state = JSON.parse(literal);
    const byType = state.searchTypeResponse?.searchTypeResponse;
    const all = aggregate(state.searchResponse?.searchAllResponse, page);
    if (combined && all) return all;
    if (byType?.page === page && Array.isArray(byType.result)) return byType;
    return all;
  }

  function renderSearch(source, prefs) {
    const keyword = params.get('keyword');
    const current = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
    const order = params.get('order') || 'totalrank';
    const combined =
      /^\/all\/?$/.test(location.pathname) &&
      current === 1 &&
      order === 'totalrank' &&
      !/^[1-4]$/.test(params.get('duration'));
    let data;
    if (!prefs.fixed) {
      try {
        data = searchData(source, current, combined);
      } catch {
        /* First-page cards can still be read directly. */
      }
    }
    const dom = prefs.fixed ? new Map() : videos(source);
    let batch = dom.size ? dom : searchCards(data?.result);
    const original = new URL(location.href);
    original.searchParams.set('bl_original', '1');
    const { shell, head, input, status } = layout(original.href, '原版搜索');
    input.value = keyword;
    if (prefs.fixed) document.title = keyword + ' - 搜索';
    function destination(page, sort, duration) {
      const url = new URL(location.href);
      url.searchParams.delete('o');
      url.searchParams.set('page', String(page));
      if (sort) {
        url.pathname = '/video';
        url.searchParams.set('order', sort);
      }
      if (duration !== undefined) {
        url.pathname = '/video';
        if (duration === '0') url.searchParams.delete('duration');
        else url.searchParams.set('duration', duration);
      }
      return url.href;
    }
    const toolbar = node('div', 'sorts');
    toolbar.setAttribute('aria-label', '视频排序');
    for (const [value, label] of Object.entries({
      totalrank: '综合排序',
      click: '最多播放',
      pubdate: '最新发布',
      dm: '最多弹幕',
      stow: '最多收藏'
    })) {
      const a = link(destination(1, value), label);
      if (value === order) a.setAttribute('aria-current', 'true');
      toolbar.append(a);
    }
    const extras = node('div', 'extras');
    const duration = node('select', 'duration-filter');
    duration.setAttribute('aria-label', '视频时长');
    ['全部时长', '10 分钟以内', '10 至 30 分钟', '30 至 60 分钟', '60 分钟以上'].forEach((label, i) =>
      duration.add(new Option(label, String(i)))
    );
    if (/^[1-4]$/.test(params.get('duration'))) duration.value = params.get('duration');
    duration.onchange = () => location.assign(destination(1, null, duration.value));
    toolbar.append(duration);
    if (!combined) extras.append(link('/all?keyword=' + encodeURIComponent(keyword), '综合搜索'));
    for (const [path, label] of [
      ['upuser', '找 UP 主'],
      ['bangumi', '番剧'],
      ['pgc', '影视'],
      ['live', '直播']
    ]) {
      extras.append(
        link('https://search.bilibili.com/' + path + '?keyword=' + encodeURIComponent(keyword), label)
      );
    }
    toolbar.append(extras);
    function pager() {
      const bar = node('div', 'pages');
      if (current > 1) bar.append(link(destination(current - 1), '上一页'));
      const total = Number.isSafeInteger(data?.numPages) && data.numPages >= current ? data.numPages : 0;
      bar.append(
        node('span', '', total && !data.aggregate ? current + ' / ' + total : '第 ' + current + ' 页')
      );
      if (batch.size && (!total || current < total)) bar.append(link(destination(current + 1), '下一页'));
      return bar;
    }
    const grid = node('main');
    const shows = node('div');
    const summary = node('div', 'bar');
    shell.append(head, status, toolbar, shows, summary, grid);
    function paint() {
      if (combined) shows.replaceChildren(blSearchMedia(data?.aggregate, keyword));
      if (!batch.size && shows.childElementCount) return;
      summary.replaceChildren(
        node('h1', '', '视频结果'),
        node('span', 'status', batch.size + ' 条'),
        pager()
      );
      grid.replaceChildren(...Array.from(batch.values(), (v) => card(v)));
      if (batch.size) shell.append(pager());
      else status.textContent = '当前页没有视频，可更换关键词或打开原版搜索。';
    }
    mount(shell);
    async function fetchAll() {
      const all = await blApi.get('web-interface/search/all/v2', { keyword, page: current });
      return aggregate(all, current);
    }
    async function load() {
      status.textContent = '正在搜索…';
      try {
        // One combined request supplies both lists on a fixed search page.
        // Keep the video-only endpoint available when combined search fails.
        data = combined ? await fetchAll().catch(() => null) : null;
        if (
          !Array.isArray(data?.result) &&
          !data?.aggregate.result.some(
            (g) => ['media_ft', 'media_bangumi'].includes(g?.result_type) && g.data?.length
          )
        )
          data = await blApi.search(keyword, current, order, duration.value);
        batch = searchCards(data.result);
        status.textContent = '';
        paint();
      } catch (error) {
        const retry = node('button', 'category', '重试');
        retry.onclick = load;
        status.replaceChildren(blApi.explain(error), retry, link(original.href, '原版搜索'));
      }
    }
    if (prefs.fixed || (!batch.size && !data)) load();
    else {
      paint();
      // A changed bootstrap format must not delay the ordinary server cards.
      if (combined && !data?.aggregate && source.querySelector('.media-card')) {
        fetchAll()
          .then((result) => shows.replaceChildren(blSearchMedia(result?.aggregate, keyword)))
          .catch(() => {});
      }
    }
  }

  blStatic('search', renderSearch);
})();
