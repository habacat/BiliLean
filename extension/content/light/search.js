(() => {
  'use strict';
  const { layout, mount } = blNavigation;
  const { node, link, card, videos, searchCards } = blCards;
  const { params } = blPage;
  // Bilibili serializes later pages as a literal with a table of repeated values.
  // Decode data tokens only. Never execute inline JavaScript from the response.
  function searchData(source) {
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
    const all = state.searchResponse?.searchAllResponse;
    const page = Number(params.get('page') || 1);
    if (byType?.page === page && Array.isArray(byType.result)) return byType;
    if (all?.page !== page) return null;
    return {
      numPages: all.numPages,
      aggregate: true,
      result: all.result?.find((r) => r.result_type === 'video')?.data
    };
  }

  function renderSearch(source) {
    const keyword = params.get('keyword');
    const current = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
    const order = params.get('order') || 'totalrank';
    let data;
    try {
      data = searchData(source);
    } catch {
      /* First-page cards can still be read directly. */
    }
    const dom = videos(source);
    const batch = dom.size ? dom : searchCards(data?.result);
    const original = new URL(location.href);
    original.searchParams.set('bl_original', '1');
    const { shell, head, input, status } = layout(original.href, '原版搜索');
    input.value = keyword;
    function destination(page, sort) {
      const url = new URL(location.href);
      url.searchParams.delete('o');
      url.searchParams.set('page', String(page));
      if (sort) {
        url.pathname = '/video';
        url.searchParams.set('order', sort);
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
    for (const [path, label] of [
      ['upuser', '找 UP 主'],
      ['bangumi', '番剧'],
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
    grid.append(...Array.from(batch.values(), (v) => card(v)));
    const summary = node('div', 'bar');
    summary.append(node('h1', '', '视频结果'), node('span', 'status', batch.size + ' 条'), pager());
    shell.append(head, status, toolbar, summary, grid);
    if (batch.size) shell.append(pager());
    else {
      const empty = node('p', 'empty', '当前页未取得视频，试试其他关键词，或');
      empty.append(link(original.href, '打开原版搜索'));
      shell.append(empty);
    }
    mount(shell);
  }

  blStatic('search', renderSearch);
})();
