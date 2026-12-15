(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  const { ready, params } = blPage;
  const { node, link, card, videos } = blCards;
  async function pinSpaceHeader(html) {
    await ready;
    const mount = document.getElementById('biliMainHeader');
    const app = document.getElementById('app');
    if (!mount && !app) return;
    // Keep a usable, separate fallback if a third-party filter blocks the header bundle.
    // Render it outside the Vue container so hydration can still finish normally.
    let fallback, current, tabs;
    const sizes = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const height = Math.ceil(entry.borderBoxSize[0].blockSize);
        if (height > 0)
          html.style.setProperty(entry.target === tabs ? '--bl-tabs' : '--bl-top', height + 'px');
      }
    });
    function update() {
      const bar = document.querySelector('.bili-header__bar');
      if (bar !== current) {
        if (current) sizes.unobserve(current);
        current = bar;
        if (bar) sizes.observe(bar, { box: 'border-box' });
      }
      if (bar && fallback) {
        fallback.remove();
        fallback = null;
      }
      if (!bar && !fallback) {
        fallback = node('nav', 'bl-space-nav');
        fallback.setAttribute('aria-label', '站点导航');
        const form = node('form');
        form.action = 'https://search.bilibili.com/all';
        const input = node('input');
        input.type = 'search';
        input.name = 'keyword';
        input.required = true;
        input.placeholder = '搜索视频或 UP 主';
        input.setAttribute('aria-label', '搜索哔哩哔哩');
        form.append(input, node('button', '', '搜索'));
        fallback.append(
          link('https://www.bilibili.com/', '首页'),
          form,
          link('https://message.bilibili.com/', '消息'),
          link('https://t.bilibili.com/', '动态'),
          link('https://www.bilibili.com/history', '历史')
        );
        document.body.append(fallback);
      }
      const nav = document.querySelector('.space-navbar');
      if (nav && nav !== tabs) {
        if (tabs) sizes.unobserve(tabs);
        tabs = nav;
        sizes.observe(nav, { box: 'border-box' });
      }
    }
    const observer = new MutationObserver(update);
    if (mount) observer.observe(mount, { childList: true });
    if (app) observer.observe(app, { childList: true });
    update();
    window.addEventListener('load', update, { once: true });
  }

  // The native uploader view sometimes reports an error despite a non-zero video count.
  // Only in that case, show public search matches whose owner link has this exact UID.
  async function spaceFallback() {
    const match = /^\/(\d+)\/upload(?:\/video)?\/?$/.exec(location.pathname);
    if (!match) return;
    await ready;
    const app = document.getElementById('app');
    if (!app) return;
    let timer, response;
    const observer = new MutationObserver(check);
    const expiry = setTimeout(() => observer.disconnect(), 18000);
    function stop() {
      clearTimeout(timer);
      clearTimeout(expiry);
      observer.disconnect();
    }
    function check() {
      if (!location.pathname.startsWith('/' + match[1] + '/upload')) return stop();
      const video = app.querySelector('.space-upload .upload-content .video');
      if (!video) return;
      if (video.querySelector('.bili-video-card__cover a')) return stop();
      const empty = video.querySelector('.empty-content');
      const name = app.querySelector('.space-header .nickname')?.textContent.trim();
      const count = app
        .querySelector('.space-upload .side-nav__item.active .side-nav__item__sub-text')
        ?.textContent.trim();
      if (
        !empty ||
        !name ||
        (!Number.parseInt(count, 10) && !/无法请求|加载失败|访问权限/.test(empty.textContent))
      )
        return;
      if (empty.querySelector('.bl-space-results') || timer) return;
      // Vue can mount a temporary empty state before the request settles.
      timer = setTimeout(() => {
        timer = null;
        if (empty.isConnected && !video.querySelector('.bili-video-card__cover a')) fill(empty, name);
        else check();
      }, 650);
    }
    async function fill(empty, name) {
      const url = 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(name);
      const wrapper = node('section', 'bl-space-results');
      const note = node('div', 'bl-note');
      const status = node('span', '', '投稿列表暂不可用，正在查找公开视频…');
      note.append(status, link(url, '站内搜索', true), link('/' + match[1] + '?bl_original=1', '原版空间'));
      wrapper.append(note);
      empty.append(wrapper);
      try {
        response ??= blMessage({ type: 'spaceSearch', name });
        const html = await response;
        if (!wrapper.isConnected || location.pathname.split('/')[1] !== match[1]) return;
        const source = node('template');
        source.innerHTML = html;
        const matches = [...videos(source.content).values()].filter(
          (v) => v.space && new URL(v.space).pathname.replace(/\/$/, '') === '/' + match[1]
        );
        if (!matches.length) throw new Error();
        const shell = node('div');
        shell.id = 'bl-home';
        const grid = node('main');
        grid.append(...matches.map((v) => card(v)));
        shell.append(grid);
        wrapper.append(shell);
        status.textContent = '投稿列表暂不可用，以下是站内搜索匹配到的 ' + matches.length + ' 条本人投稿。';
      } catch {
        status.textContent = '暂时无法加载投稿，请稍后重试或打开原版空间。';
      }
    }
    observer.observe(app, { childList: true, subtree: true, characterData: true });
    check();
  }

  Promise.all([blPage.settings, blPage.root])
    .then(([prefs, html]) => {
      if (!prefs.enabled || !prefs.space || params.has('bl_original')) return;
      const uid = location.pathname.match(/^\/(\d+)(?:\/|$)/)?.[1];
      if (uid) html.style.setProperty('--bl-uid', '"UID ' + uid + '"');
      html.dataset.blSpace = '';
      return Promise.all([pinSpaceHeader(html), spaceFallback()]);
    })
    .catch(blReport);
})();
