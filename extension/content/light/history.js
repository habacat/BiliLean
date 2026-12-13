(() => {
  'use strict';
  const { layout, mount } = blNavigation;
  const { node, link, card, historyItem } = blCards;
  function renderHistory() {
    const original = '/history?bl_original=1';
    const { shell, head, status } = layout(original, '原版历史');
    const bar = node('div', 'bar history-bar');
    const filter = node('form', 'history-filter');
    const field = node('input');
    field.type = 'search';
    field.placeholder = '搜索观看记录';
    field.maxLength = 100;
    field.setAttribute('aria-label', '搜索观看记录');
    filter.append(field, node('button', '', '查找'));
    bar.append(node('h1', '', '历史记录'), filter);
    const tools = node('div', 'sorts');
    const grid = node('main');
    const bottom = node('div', 'pages');
    const more = node('button', 'refresh', '加载更多');
    bottom.append(more);
    shell.append(head, bar, tools, status, grid, bottom);
    shell.classList.add('history-view');
    mount(shell);
    let type = 'all',
      keyword = '',
      cursor,
      page,
      request,
      skipped;
    const seen = new Set();
    for (const [value, label] of Object.entries({
      all: '全部',
      archive: '视频',
      live: '直播',
      article: '专栏'
    })) {
      const button = node('button', 'category', label);
      button.dataset.type = value;
      button.addEventListener('click', () => {
        type = value;
        load(true);
      });
      tools.append(button);
    }
    const extra = node('div', 'extras');
    extra.append(link(original, '筛选及管理记录'));
    tools.append(extra);
    filter.addEventListener('submit', (e) => {
      e.preventDefault();
      keyword = field.value.trim();
      load(true);
    });
    field.addEventListener('search', () => {
      if (!field.value && keyword) {
        keyword = '';
        load(true);
      }
    });
    more.onclick = () => load(false);

    async function load(reset) {
      if (reset) {
        request?.abort();
        grid.replaceChildren();
        seen.clear();
        skipped = 0;
        page = 1;
        cursor = { max: 0, view_at: 0, business: '' };
        for (const button of tools.querySelectorAll('.category')) {
          button.setAttribute('aria-pressed', String(type === button.dataset.type));
        }
      }
      const controller = (request = new AbortController());
      const timeout = setTimeout(() => controller.abort(), 12000);
      const url = new URL(
        'https://api.bilibili.com/x/web-interface/history/' + (keyword ? 'search' : 'cursor')
      );
      url.search = new URLSearchParams(
        keyword
          ? {
              pn: page,
              keyword,
              business: type,
              add_time_start: 0,
              add_time_end: 0,
              arc_max_duration: 0,
              arc_min_duration: 0,
              device_type: 0
            }
          : { ...cursor, ps: 20, type }
      );
      more.disabled = true;
      more.hidden = true;
      status.textContent = '正在读取历史记录…';
      try {
        const response = await fetch(url, {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal
        });
        if (!response.ok) throw new Error();
        const { code, data } = await response.json();
        if (controller !== request) return;
        if (code === -101) {
          grid.replaceChildren();
          status.replaceChildren(
            node('span', '', '登录后可查看观看记录。'),
            link(original, '打开原版历史登录')
          );
          return;
        }
        if (code !== 0 || !Array.isArray(data?.list)) throw new Error();
        const before = seen.size;
        for (const row of data.list) {
          const h = row.history || {};
          const key = [h.business, row.kid || h.oid || h.bvid, h.page, row.view_at].join(':');
          if (seen.has(key)) continue;
          seen.add(key);
          const item = historyItem(row);
          if (item) grid.append(card(item));
          else skipped++;
        }
        let next = Boolean(data.has_more);
        if (!keyword) {
          const c = data.cursor;
          next =
            !!c &&
            !!c.view_at &&
            (String(c.max) !== String(cursor.max) ||
              c.view_at !== cursor.view_at ||
              c.business !== cursor.business);
          if (next) cursor = { max: c.max, view_at: c.view_at, business: c.business || '' };
        }
        page++;
        more.hidden = !next || before === seen.size;
        more.textContent = '加载更多';
        status.textContent = grid.childElementCount ? '' : keyword ? '没有匹配的记录。' : '暂无观看记录。';
        if (skipped)
          status.replaceChildren(
            node('span', '', '另有 ' + skipped + ' 条记录无法直接打开。'),
            link(original, '查看完整历史')
          );
      } catch {
        if (controller !== request) return;
        status.replaceChildren(node('span', '', '暂时无法读取记录。'), link(original, '打开原版历史'));
        more.hidden = false;
        more.textContent = '重试';
      } finally {
        clearTimeout(timeout);
        if (controller === request) more.disabled = false;
      }
    }
    load(true);
  }

  blStatic('history', renderHistory);
})();
