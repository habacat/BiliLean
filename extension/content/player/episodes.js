// The episode page is a React tree, separate from the regular video page.
// Keep the actual player, episode list and account actions in their original parents.
(() => {
  'use strict';
  if (!/^\/bangumi\/play\/(?:ep|ss)\d+\/?$/.test(location.pathname)) return;
  const { node, link, safeURL } = blCards;
  const titleSelector = '[class*="mediainfo_mediaTitle__"]';
  const listSelector = '.plp-r > [class*="recommend_wrap__"] > div:has(> [class*="RecommendItem_wrap__"])';
  const text = (el) => el?.textContent.trim().replace(/\s+/g, ' ') || '';
  const set = (el, value) => {
    if (el.textContent !== value) el.textContent = value;
  };
  function install() {
    const html = document.documentElement;
    if (!html.hasAttribute('data-bl-episode')) return;
    const controller = new AbortController();
    const { signal } = controller;
    const heading = node('div', 'bl-episode-heading');
    const title = node('h1');
    const meta = node('div', 'bl-episode-meta');
    const stats = node('span');
    const trial = node('span', 'bl-episode-trial', '试看中');
    const id = node('code');
    const jump = node('button', '', '讨论区 ↓');
    jump.type = 'button';
    jump.onclick = () => document.querySelector('#comment-module')?.scrollIntoView({ block: 'start' });
    meta.append(stats, trial, id, jump);
    heading.append(title, meta);
    const publisher = node('div', 'bl-episode-publisher');
    const channel = node('div');
    const info = node('div');
    publisher.append(channel, info);
    const more = node('button', 'bl-more-videos');
    more.type = 'button';
    let layout,
      recommendations,
      exitRequested = false,
      previousPath,
      frame;
    const observe = new MutationObserver(schedule);
    function schedule() {
      if (!frame && !signal.aborted) frame = requestAnimationFrame(sync);
    }
    function clear() {
      observe.disconnect();
      exitRequested = false;
      layout?.removeAttribute('data-bl-grid');
      layout?.removeAttribute('data-bl-allow-wide');
      heading.remove();
      publisher.remove();
      more.remove();
      recommendations?.removeAttribute('data-bl-expanded');
      recommendations = layout = null;
    }
    function trim() {
      const extra =
        (recommendations?.querySelectorAll(':scope > [class*="RecommendItem_wrap__"]').length || 0) - 12;
      if (extra <= 0) return more.remove();
      const expanded = recommendations.hasAttribute('data-bl-expanded');
      more.setAttribute('aria-expanded', String(expanded));
      set(more, expanded ? '收起推荐' : `展开其余 ${extra} 个推荐`);
      if (recommendations.nextElementSibling !== more) recommendations.after(more);
    }
    more.onclick = () => {
      if (!recommendations.toggleAttribute('data-bl-expanded')) more.scrollIntoView({ block: 'nearest' });
      trim();
    };
    function sync() {
      frame = 0;
      if (signal.aborted || !html.hasAttribute('data-bl-episode-layout')) return;
      const next = document.querySelector('.home-container > .main-container > .plp-layout');
      if (layout !== next) clear();
      const container = next?.querySelector(':scope > .plp-player #bilibili-player .bpx-player-container');
      // Wait for the client to mount its player. Appending to the server's
      // empty shell earlier would invalidate React's hydration.
      if (
        !container ||
        !next.querySelector(':scope > .plp-r-wrap') ||
        !next.querySelector(':scope > .plp-left-wrap')
      )
        return;
      layout = next;
      const name = layout.querySelector(titleSelector);
      const episode = layout.querySelector('.bpx-player-top-title');
      const series = text(name);
      const part = text(episode);
      const media = name?.parentElement;
      const owner = layout.querySelector('#ogv_weslie_up_info a[href*="space.bilibili.com"]');
      const about = layout.querySelector('[class*="mediainfo_mediaDesc__"]');
      const stat = media?.querySelector('[class*="mediainfo_statRow__"]');
      const bv = text(about?.querySelector('a[href*="/video/BV"]'));
      observe.disconnect();
      // Ignore danmaku, progress updates, chat and recommendations' images.
      for (const el of [
        layout,
        layout.querySelector('.plp-r'),
        layout.querySelector('.player-left-components'),
        layout.querySelector('.bpx-player-top-wrap')
      ]) {
        if (el) observe.observe(el, { childList: true });
      }
      for (const el of [media, episode]) {
        if (el) observe.observe(el, { childList: true, subtree: true, characterData: true });
      }
      const list = html.hasAttribute('data-bl-episode-recommendations')
        ? layout.querySelector(listSelector)
        : null;
      if (list !== recommendations || previousPath !== location.pathname) {
        recommendations?.removeAttribute('data-bl-expanded');
        recommendations = list;
        previousPath = location.pathname;
      }
      if (list) observe.observe(list, { childList: true });
      trim();
      if (!series && !part) return;
      const full = series && part && !part.includes(series) ? series + '　' + part : part || series;
      set(title, full);
      title.title = full;
      set(stats, text(stat).replace(/\s*·\s*/g, '　'));
      set(id, /^BV[\da-zA-Z]{10}$/.test(bv) ? bv : '');
      jump.hidden = !layout.querySelector('#comment-module');
      const summary = text(about)
        .split('·')
        .map((s) => s.trim())
        .filter((s) => s && s !== bv)
        .join('　');
      set(info, summary);
      info.title = summary;
      const href = safeURL(
        name?.getAttribute('href'),
        /^www\.bilibili\.com$/,
        /^\/bangumi\/media\/md\d+\/?$/
      );
      publisher.toggleAttribute('data-owner', !!owner);
      if (!owner && (channel.textContent !== series || channel.firstChild?.href !== (href || undefined)))
        channel.replaceChildren(href ? link(href, series, true) : series);
      if (heading.parentNode !== layout || publisher.parentNode !== layout) layout.append(heading, publisher);
      if (!layout.hasAttribute('data-bl-grid')) layout.dataset.blGrid = '';
      // CSS already reserves the two columns before the React player exists.
      // Ignore the site's initial wide class until the native control agrees.
      if (!layout.hasAttribute('data-bl-allow-wide')) {
        const toggle = container.querySelector('.bpx-player-ctrl-wide');
        const home = layout.closest('.home-container');
        if (toggle && container.dataset.screen === 'normal' && !home.classList.contains('wide')) {
          layout.dataset.blAllowWide = '';
        } else {
          observe.observe(container, { attributes: true, attributeFilter: ['data-screen'] });
          observe.observe(home, { attributes: true, attributeFilter: ['class'] });
          if (toggle) observe.observe(toggle, { attributes: true, attributeFilter: ['class'] });
          if (
            !exitRequested &&
            container.dataset.screen === 'wide' &&
            toggle?.classList.contains('bpx-state-entered')
          ) {
            exitRequested = true;
            toggle.click();
          }
        }
      }
    }
    document.addEventListener(
      'click',
      (event) => {
        if (event.isTrusted && layout && event.target.closest?.('.bpx-player-ctrl-wide'))
          layout.dataset.blAllowWide = '';
      },
      { capture: true, signal }
    );
    for (const type of ['loadedmetadata', 'playing', 'bl-episode-ready'])
      document.addEventListener(type, schedule, { signal, capture: true });
    document.addEventListener(
      'animationstart',
      (e) => {
        if (e.animationName === 'bl-episode-ready') schedule();
      },
      { signal, capture: true }
    );
    window.navigation?.addEventListener('currententrychange', schedule, { signal });
    window.addEventListener('load', schedule, { signal, once: true });
    const flags = new MutationObserver(() => {
      if (!html.hasAttribute('data-bl-episode')) {
        flags.disconnect();
        controller.abort();
        cancelAnimationFrame(frame);
      }
      if (!html.hasAttribute('data-bl-episode-layout')) clear();
      else schedule();
    });
    flags.observe(html, {
      attributes: true,
      attributeFilter: ['data-bl-episode-layout', 'data-bl-episode', 'data-bl-episode-recommendations']
    });
    schedule();
  }
  Promise.all([blPage.startup, blPage.ready]).then(install).catch(blReport);
})();
