// Only Bilibili's two official catalog groups supply seasons and episodes.
const blSearchMedia = (() => {
  'use strict';
  const { node, link, safeURL, searchText } = blCards;
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' });
  const catalogs = {
    media_ft: ['影视', 'pgc'],
    media_bangumi: ['番剧', 'bangumi']
  };
  const playback = (value) =>
    safeURL(
      typeof value === 'string' && value.replace(/^http:/, 'https:'),
      /^www\.bilibili\.com$/,
      /^\/bangumi\/play\/(?:ss|ep)[1-9]\d*\/?$/
    );
  function badge(parent, badges) {
    const text = searchText(badges?.[0]?.text);
    if (!text) return;
    const label = node('span', 'show-badge', text);
    if (text.includes('会员')) label.classList.add('show-vip');
    parent.append(label);
  }

  function episodes(item, actions, rows, title) {
    if (!Array.isArray(rows)) return;
    const seen = new Set();
    const list = [];
    for (const ep of rows) {
      const url = playback(ep?.url);
      const label = searchText(ep?.index_title) || searchText(ep?.title);
      if (!url || !label || ep.is_ad || ep.ad_info) continue;
      const path = new URL(url).pathname.replace(/\/$/, '');
      if (!path.startsWith('/bangumi/play/ep') || seen.has(path)) continue;
      if (ep.id != null && path !== '/bangumi/play/ep' + ep.id) continue;
      seen.add(path);
      list.push({ url, label, ep });
    }
    if (!list.length) return;
    function choice({ url, label, ep }) {
      const a = link(url, '', true);
      a.className = 'show-episode';
      const number = node('span', 'show-number', label);
      if (label.length >= 3) number.dataset.long = '';
      a.append(number);
      badge(a, ep.badges);
      a.title = [title, label, searchText(ep.long_title), searchText(ep.badges?.[0]?.text)]
        .filter(Boolean)
        .join(' ');
      a.setAttribute('aria-label', a.title);
      return a;
    }
    const quick = node('div', 'show-choices');
    actions.append(quick);
    if (list.length <= 6) {
      quick.append(...list.map(choice));
      return;
    }
    // Long-running shows can have thousands of episodes. Build only the
    // selected range, and keep the most recent episode one click away.
    const more = node('button', 'show-more', '…');
    const drawer = node('div', 'show-picker');
    drawer.hidden = true;
    const label = '展开全部 ' + list.length + ' 集';
    more.title = label;
    more.setAttribute('aria-label', label);
    more.setAttribute('aria-expanded', 'false');
    more.onclick = () => {
      if (!drawer.childElementCount) {
        const pageSize = 50;
        const choices = node('div', 'show-grid');
        const show = (start) => choices.replaceChildren(...list.slice(start, start + pageSize).map(choice));
        if (list.length > pageSize) {
          const select = node('select');
          select.setAttribute('aria-label', '选集范围');
          for (let i = 0; i < list.length; i += pageSize) {
            const end = Math.min(i + pageSize, list.length);
            select.add(new Option(`${list[i].label} 至 ${list[end - 1].label}`, String(i)));
          }
          select.onchange = () => show(Number(select.value));
          drawer.append(select);
        }
        drawer.append(choices);
        show(0);
      }
      drawer.hidden = !drawer.hidden;
      more.title = drawer.hidden ? label : '收起选集';
      more.setAttribute('aria-label', more.title);
      more.setAttribute('aria-expanded', String(!drawer.hidden));
    };
    quick.append(...list.slice(0, 4).map(choice), more, choice(list.at(-1)));
    item.append(drawer);
  }

  function season(row, catalog) {
    if (row?.type !== catalog || row.is_ad || row.ad_info || row.business_info) return;
    const url = playback(row.url) || playback(row.goto_url);
    const title = searchText(row.title);
    if (!url || !title) return;
    const item = node('div', 'show-item');
    const body = node('div', 'show-body');
    const poster = link(url, '', true);
    poster.className = 'show-poster';
    poster.setAttribute('aria-label', title);
    const cover = safeURL(
      String(row.cover || '').replace(/^http:/, 'https:'),
      /^i\d+\.hdslb\.com$/,
      /^\/bfs\//
    );
    if (cover) {
      const img = node('img');
      img.alt = '';
      img.decoding = 'async';
      img.src = /[@?]/.test(cover) ? cover : cover + '@320w_426h_1c.webp';
      poster.append(img);
    }
    badge(poster, row.badges?.length ? row.badges : row.display_info);
    const info = node('div', 'show-info');
    const heading = node('h2');
    const type = searchText(row.season_type_name);
    if (type) heading.append(node('span', 'show-kind', type));
    const name = link(url, title, true);
    name.title = title;
    heading.append(name);
    info.append(heading);
    const published = new Date(row.pubtime * 1000);
    const when =
      searchText(row.fix_pubtime_str) ||
      (row.pubtime > 0 && Number.isFinite(published.getTime()) ? date.format(published) : '');
    const index = searchText(row.index_show);
    const meta = [
      searchText(row.styles) || searchText(row.areas),
      when && !index.includes(when) && when,
      index
    ]
      .filter(Boolean)
      .join('　');
    const staff = searchText(row.staff).replace(/\s+/g, ' ');
    const desc = searchText(row.desc);
    for (const [cls, text] of [
      ['show-facts', meta],
      ['show-staff', staff && '制作团队 ' + staff],
      ['show-desc', desc]
    ]) {
      if (!text) continue;
      const line = node('div', cls, text);
      line.title = text;
      info.append(line);
    }
    const actions = node('div', 'show-actions');
    const watch = link(url, searchText(row.button_text) || '立即观看', true);
    watch.className = 'show-watch';
    actions.append(watch);
    body.append(poster, info, actions);
    item.append(body);
    if (row.is_selection !== 0) episodes(item, actions, row.eps, title);
    return item;
  }
  return (all, keyword) => {
    const fragment = document.createDocumentFragment();
    if (!Array.isArray(all?.result)) return fragment;
    for (const group of all.result) {
      const key = group?.result_type;
      if (!Object.hasOwn(catalogs, key) || !Array.isArray(group.data)) continue;
      const [label, route] = catalogs[key];
      const section = node('section', 'show-results');
      section.setAttribute('aria-label', '相关' + label + '作品');
      const grid = node('div', 'show-list');
      for (const row of group.data) {
        const item = season(row, key);
        if (item) grid.append(item);
        if (grid.childElementCount === 3) break;
      }
      if (!grid.childElementCount) continue;
      section.append(grid);
      const count = all.top_tlist?.[key];
      if (Number.isSafeInteger(count) && count > grid.childElementCount) {
        const more = link(
          `https://search.bilibili.com/${route}?keyword=${encodeURIComponent(keyword)}`,
          `查看全部 ${count} 部相关${label}作品`
        );
        more.className = 'show-all';
        section.append(more);
      }
      fragment.append(section);
    }
    return fragment;
  };
})();
