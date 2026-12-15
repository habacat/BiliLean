const blLive = (() => {
  'use strict';
  const { node, link, safeURL } = blCards;
  const id = (n) => (typeof n === 'string' || Number.isSafeInteger(n)) && /^[1-9]\d{0,18}$/.test(n);
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  function address(mode) {
    const url = new URL(location.href);
    for (const key of ['bl_chat', 'bl_player', 'bl_original']) url.searchParams.delete(key);
    if (mode) url.searchParams.set('bl_' + mode, '1');
    return url.href;
  }
  function cover(src) {
    return safeURL(text(src).replace(/^http:/, 'https:'), /^i\d+\.hdslb\.com$/, /^\/bfs\//);
  }
  function area(parent, child = 0) {
    if (!id(parent)) return 'https://live.bilibili.com/';
    return `https://live.bilibili.com/p/eden/area-tags?parentAreaId=${parent}&areaId=${id(child) ? child : 0}`;
  }
  function layout(room) {
    const base = blNavigation.layout(address('original'), room ? '原版直播间' : '原版直播');
    base.shell.classList.add('bl-live');
    const nav = base.head.querySelector('.bl-live-link');
    nav.textContent = '直播首页';
    if (!room && location.pathname === '/') nav.setAttribute('aria-current', 'page');
    const input = base.input;
    input.placeholder = '搜索直播或输入房间号';
    input.setAttribute('aria-label', input.placeholder);
    input.form.action = 'https://search.bilibili.com/live';
    input.form.onsubmit = (e) => {
      const value = input.value.trim();
      if (!value || id(value)) {
        e.preventDefault();
        if (value) location.assign('https://live.bilibili.com/' + value);
      }
    };
    return base;
  }
  function action(label, className = 'refresh') {
    const button = node('button', className, label);
    button.type = 'button';
    return button;
  }
  function message(status, error, handler) {
    const retry = action('重试');
    retry.onclick = handler;
    status.replaceChildren(
      node('span', '', blApi.explain(error)),
      retry,
      link(address('original'), '打开原版')
    );
  }
  return Object.freeze({ id, text, address, area, cover, layout, action, message });
})();
