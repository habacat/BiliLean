// Untrusted page/API records enter here. Only validated links and text reach live DOM.
const blCards = (() => {
  'use strict';
  const { safeURL } = blPage;
  const node = (tag, name, text) => {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (text) el.textContent = text;
    return el;
  };
  function link(url, text, newTab = false) {
    const el = node('a', '', text);
    el.href = blCleanVideoURL(url);
    if (newTab) {
      el.target = '_blank';
      el.rel = 'noopener';
    }
    return el;
  }
  // Preserve a card's timestamp, episode and comment anchor only if its URL
  // actually points to the same video as the API record.
  function videoTarget(id, href) {
    const path = '/video/' + id;
    const url = safeURL(
      String(href || '').replace(/^http:/, 'https:'),
      /^www\.bilibili\.com$/,
      /^\/video\/(BV\w+|av\d+)\/?$/
    );
    return url && new URL(url).pathname.replace(/\/$/, '') === path
      ? url
      : 'https://www.bilibili.com' + path + '/';
  }
  function videos(root) {
    const cards = new Map();
    for (const el of root.querySelectorAll('.bili-video-card')) {
      if (el.querySelector('.bili-video-card__stats--ad, a[href*="//cm.bilibili.com/"]')) continue;
      const title = el.querySelector('h3 a, .bili-video-card__info--tit a, a:has(> h3)');
      const url = safeURL(title?.getAttribute('href'), /^www\.bilibili\.com$/, /^\/video\/(BV\w+|av\d+)\/?$/);
      if (!url || !title.textContent.trim()) continue;
      const path = new URL(url).pathname.replace(/\/$/, '');
      const owner = el.querySelector('.bili-video-card__info--owner');
      const img = el.querySelector('.bili-video-card__cover img, .bili-video-card__image img');
      const get = (cls) => el.querySelector('.bili-video-card__' + cls)?.textContent.trim() || '';
      cards.set(path, {
        path,
        url,
        title: title.textContent.trim(),
        author: get('info--author'),
        reason: get('info--rcmd') || get('info--tag') || get('info--recommend'),
        duration: get('stats__duration'),
        views: get('stats--text') || get('stats--item'),
        date: get('info--date').replace(/^\u00b7\s*/, ''),
        space: safeURL(owner?.getAttribute('href'), /^space\.bilibili\.com$/, /^\/\d+\/?$/),
        cover: safeURL(
          img?.currentSrc ||
            img
              ?.closest('picture')
              ?.querySelector('source[type="image/avif"]')
              ?.getAttribute('srcset')
              ?.split(/[,\s]/)[0] ||
            img?.getAttribute('src') ||
            img?.getAttribute('data-src'),
          /^i\d+\.hdslb\.com$/,
          /^\/bfs\//
        )
      });
    }
    if (cards.size) return cards;
    // When CSS classes change, accept only semantic video links with a title.
    // No server-supplied markup, unverified image URLs or promotional wrappers.
    for (const a of root.querySelectorAll('a[href*="/video/"]')) {
      if (a.closest('nav,header,footer,[data-ad],.ad-report,[class*="advert"]')) continue;
      const url = safeURL(a.getAttribute('href'), /^www\.bilibili\.com$/, /^\/video\/(BV\w+|av\d+)\/?$/);
      const title = (
        a.getAttribute('title') ||
        a.querySelector('h2,h3,img[alt]')?.getAttribute('alt') ||
        a.querySelector('h2,h3')?.textContent ||
        (a.closest('h2,h3') && a.textContent)
      )?.trim();
      if (!url || !title || title.length > 300) continue;
      const path = new URL(url).pathname.replace(/\/$/, '');
      const group = a.closest('article,li,[data-bvid]') || a;
      if (group.querySelector('a[href*="//cm.bilibili.com/"],[data-ad],.bili-video-card__stats--ad'))
        continue;
      const owner = group.querySelector('a[href*="space.bilibili.com/"]');
      const img = group.querySelector('img');
      const cover = safeURL(
        img?.getAttribute('src') || img?.getAttribute('data-src'),
        /^i\d+\.hdslb\.com$/,
        /^\/bfs\//
      );
      const space = safeURL(owner?.getAttribute('href'), /^space\.bilibili\.com$/, /^\/\d+\/?$/);
      if (!cards.has(path))
        cards.set(path, { path, url, title, cover, space, author: owner?.textContent.trim() });
    }
    return cards;
  }
  function card(v, withCover = true) {
    const el = node('article');
    const a = link(v.url || 'https://www.bilibili.com' + v.path + '/', '', true);
    const cover = node('div', 'cover');
    if (v.cover) {
      const img = node('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      if (withCover === false) img.dataset.cover = v.cover;
      else img.src = v.cover;
      cover.append(img);
    }
    if (v.duration) cover.append(node('span', 'duration', v.duration));
    if (v.percent > 0) {
      const progress = node('progress', 'watch-progress');
      progress.max = 100;
      progress.value = v.percent;
      progress.setAttribute('aria-label', '已观看进度');
      cover.append(progress);
    }
    const title = node('h3', '', v.title);
    a.title = v.title;
    a.append(cover, title);
    const meta = node('div', 'meta');
    if (v.author) meta.append(v.space ? link(v.space, v.author, true) : node('span', '', v.author));
    meta.append(node('span', '', [v.views && v.views + '播放', v.date].filter(Boolean).join('　')));
    el.append(a, meta);
    return el;
  }
  function clock(seconds) {
    const n = Math.floor(Math.max(0, Number(seconds) || 0));
    const pad = (v) => String(v).padStart(2, '0');
    return (n >= 3600 ? Math.floor(n / 3600) + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
  }

  function historyItem(row) {
    if (!row || typeof row !== 'object') return null;
    const h = row.history || {};
    const id = (v) => /^[1-9]\d*$/.test(v);
    const video = ['archive', 'pgc', 'cheese'].includes(h.business);
    let url = safeURL(
      String(row.uri || '').replace(/^http:/, 'https:'),
      /^(www|live)\.bilibili\.com$/,
      /^\/(video\/|bangumi\/play\/|cheese\/play\/|read\/|opus\/|\d+)/
    );
    if (h.business === 'archive' && /^BV\w+$/.test(h.bvid)) url = videoTarget(h.bvid, url);
    if (!url && h.business === 'archive' && id(h.oid))
      url = 'https://www.bilibili.com/video/av' + h.oid + '/';
    if (!url && ['pgc', 'cheese'].includes(h.business) && id(h.epid)) {
      url = 'https://www.bilibili.com/' + (h.business === 'pgc' ? 'bangumi' : 'cheese') + '/play/ep' + h.epid;
    }
    if (!url && h.business === 'article' && id(h.oid)) url = 'https://www.bilibili.com/read/cv' + h.oid;
    if (!url && h.business === 'live' && id(h.oid)) url = 'https://live.bilibili.com/' + h.oid;
    if (!url) return null;
    const dest = new URL(url);
    const length = Number(row.duration) || 0;
    const watched = Number(row.progress) || 0;
    const done = watched < 0 || (length > 0 && watched >= length);
    if (video) {
      if (h.page > 1 && id(h.page)) dest.searchParams.set('p', h.page);
      if (watched > 0 && !done) dest.searchParams.set('t', Math.floor(watched));
      else if (done) dest.searchParams.delete('t');
    }
    const cover = safeURL(
      String(row.covers?.[0] || row.cover || '').replace(/^http:/, 'https:'),
      /^i\d+\.hdslb\.com$/,
      /^\/bfs\//
    );
    const when = new Date(Number(row.view_at) * 1000);
    const label =
      video && length > 0 ? (done ? '已看完' : clock(watched) + ' / ' + clock(length)) : row.tag_name;
    const part = h.page > 1 ? 'P' + h.page + ' ' : '';
    return {
      url: dest.href,
      title: part + (row.title || h.part || '无标题'),
      author: row.author_name,
      date: Number.isFinite(when.getTime())
        ? when.toLocaleString('zh-CN', {
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
          })
        : '',
      space: id(row.author_mid) ? 'https://space.bilibili.com/' + row.author_mid : '',
      duration: label,
      percent: video && length > 0 ? (done ? 100 : (100 * watched) / length) : 0,
      cover: cover && !/[@?]/.test(cover) ? cover + '@672w_378h_1c.webp' : cover
    };
  }

  function searchText(value) {
    if (typeof value !== 'string') return '';
    return value
      .replace(/<\/?em\b[^>]*>/gi, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
  }

  function searchCards(rows) {
    const cards = new Map();
    if (!Array.isArray(rows)) return cards;
    for (const v of rows) {
      if (v?.type !== 'video' || v.is_ad || v.ad_info || v.business_info || !/^BV[\w]+$/.test(v.bvid))
        continue;
      const title = searchText(v.title);
      if (!title) continue;
      const path = '/video/' + v.bvid;
      const time = /^(\d{1,5}):([0-5]?\d)$/.exec(v.duration);
      const cover = safeURL(
        String(v.pic || '').replace(/^http:/, 'https:'),
        /^i\d+\.hdslb\.com$/,
        /^\/bfs\//
      );
      const date = new Date(v.pubdate * 1000);
      cards.set(path, {
        path,
        url: videoTarget(v.bvid, v.arcurl),
        title,
        author: String(v.author || ''),
        duration: time ? clock(+time[1] * 60 + +time[2]) : String(v.duration || ''),
        plays: v.play,
        reason: v.reason,
        space: /^\d+$/.test(v.mid) ? 'https://space.bilibili.com/' + v.mid : '',
        cover: cover && !cover.includes('@') && !cover.includes('?') ? cover + '@672w_378h_1c.webp' : cover,
        date: Number.isFinite(date.getTime()) ? date.toLocaleDateString('zh-CN') : '',
        views: v.play >= 10000 ? (v.play / 10000).toFixed(1) + '万' : String(v.play ?? '')
      });
    }
    return cards;
  }

  function archives(rows) {
    if (!Array.isArray(rows)) return new Map();
    return searchCards(
      rows
        .filter(
          (v) =>
            v &&
            (!v.goto || v.goto === 'av') &&
            !v.ad_info &&
            !v.business_info &&
            !v.is_ad &&
            typeof v.title === 'string' &&
            typeof v.bvid === 'string'
        )
        .map((v) => ({
          type: 'video',
          bvid: v.bvid,
          title: v.title,
          pic: v.pic || v.cover,
          author: v.owner?.name || v.author,
          mid: v.owner?.mid || v.mid,
          play: v.stat?.view ?? v.play,
          reason: v.rcmd_reason?.content,
          duration: v.duration > 0 ? clock(v.duration) : v.length || '',
          pubdate: v.pubdate || v.created
        }))
    );
  }
  return Object.freeze({
    node,
    link,
    safeURL,
    videoTarget,
    videos,
    card,
    clock,
    historyItem,
    searchText,
    searchCards,
    archives
  });
})();
