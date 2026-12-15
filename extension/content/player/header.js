(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  // The server shell and the interactive header have different markup. Fill
  // the shell's empty search slot until the native form takes over.
  function earlyHeader() {
    if (!location.pathname.startsWith('/video/')) return;
    const observer = new MutationObserver(attach);
    const done = () => {
      observer.disconnect();
      draft?.form?.remove();
      shortcuts?.remove();
    };
    let draft, shortcuts;
    function attach() {
      const mount = document.getElementById('biliMainHeader');
      if (!mount) return;
      const native = mount.querySelector('.nav-search-input');
      if (native) {
        if (draft?.value && !native.value) {
          native.value = draft.value;
          native.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (draft && document.activeElement === draft) native.focus({ preventScroll: true });
        done();
        document.dispatchEvent(new Event('bl-header-live'));
        return;
      }
      const slot = mount.querySelector('.fixed-header .center-search-container:empty');
      if (!slot || draft || !document.body || !CSS.supports('anchor-name:--bl-search')) return;
      const form = document.createElement('form');
      form.className = 'bl-early-search';
      form.action = 'https://search.bilibili.com/all';
      draft = document.createElement('input');
      draft.name = 'keyword';
      draft.placeholder = '搜索视频';
      draft.setAttribute('aria-label', '搜索视频');
      const button = document.createElement('button');
      button.textContent = '搜索';
      form.append(draft, button);

      shortcuts = document.createElement('nav');
      shortcuts.className = 'bl-early-nav';
      shortcuts.setAttribute('aria-label', '快捷入口');
      const hidden = document.documentElement.dataset.blHideNav?.split(' ') || [];
      for (const [key, text, url] of [
        ['message', '消息', 'https://message.bilibili.com/'],
        ['dynamic', '动态', 'https://t.bilibili.com/'],
        ['history', '历史', 'https://www.bilibili.com/history']
      ]) {
        if (hidden.includes(key)) continue;
        const link = document.createElement('a');
        link.href = url;
        link.textContent = text;
        shortcuts.append(link);
      }
      document.body.append(form, shortcuts);
      observer.disconnect();
      observer.observe(mount, { childList: true, subtree: true });
    }
    observer.observe(document, { childList: true, subtree: true });
    attach();
    // Bound a missing mount. A mounted shell only watches its own children.
    setTimeout(() => {
      if (!draft) done();
    }, 15000);
    document.addEventListener('bl-compat-stop', done, { once: true });
  }
  blPage.startup
    .then(() => {
      if (document.documentElement.hasAttribute('data-bl-video')) earlyHeader();
    })
    .catch(blReport);

  // Keep the site's event handlers, full text and follow state. Only observe the
  // small action panel, which Vue replaces after the login state is resolved.
  function compactFollow() {
    const panel = document.querySelector('.up-info--right .up-info__btn-panel');
    if (!panel) return;
    const update = () => {
      for (const el of panel.querySelectorAll('.follow-btn-inner')) {
        const full = el.textContent.trim().replace(/\s+/g, ' ');
        const match = /^(关注|已关注|互相关注)(?:\s*[\d.,]+[万亿]?)?$/.exec(full);
        if (el.dataset.blTitle && el.title === el.dataset.blTitle) el.removeAttribute('title');
        delete el.dataset.blTitle;
        if (!match) {
          delete el.dataset.blLabel;
          continue;
        }
        el.dataset.blLabel = match[1];
        if (!el.title && full !== match[1]) el.title = el.dataset.blTitle = full;
      }
    };
    update();
    new MutationObserver(update).observe(panel, { subtree: true, childList: true, characterData: true });
  }
  function addShortcuts() {
    compactFollow();
    if (!CSS.supports('position-anchor: --bl-meta') || !document.body || document.querySelector('.bl-jump'))
      return;
    const info = document.querySelector('.up-info-container');
    const title = document.querySelector('.video-info-container');
    const panel = info?.closest('.up-panel-container');
    if (info && title && panel) {
      // Natural profile -> title minimum -> panel minimum. No child height
      // depends on the panel's minimum, so larger fonts can shrink back too.
      const sizes = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const other = entry.target === info ? title : panel;
          const height = Math.ceil(entry.borderBoxSize[0].blockSize);
          const size = Math.max(72, height) + 'px';
          if (height && other.style.getPropertyValue('--bl-head-size') !== size)
            other.style.setProperty('--bl-head-size', size);
        }
      });
      sizes.observe(info, { box: 'border-box' });
      sizes.observe(title, { box: 'border-box' });
    }
    const bar = document.createElement('div');
    bar.className = 'bl-jump';
    const id = document.createElement('code');
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.textContent = '讨论区 ↓';
    jump.onclick = () =>
      document.querySelector('#commentapp, bili-comments, #comment')?.scrollIntoView({ block: 'start' });
    function update() {
      // Only evaluate the anchor when the player or route changes. A root :has()
      // makes every unrelated DOM insertion a potential full-page style invalidation.
      if (!document.querySelector('.video-info-meta')) {
        bar.remove();
        return;
      }
      const next = location.pathname.match(/BV[\w]+|av\d+/)?.[0] || '';
      if (id.textContent !== next) id.textContent = next;
      if (!bar.isConnected) document.body.append(bar);
    }
    bar.append(id, jump);
    update();
    window.addEventListener('load', update, { once: true });
    window.navigation?.addEventListener('currententrychange', update);
    document.addEventListener('loadedmetadata', update, true);
  }

  blPage.settings
    .then(async (prefs) => {
      if (!prefs?.enabled || !blConnected()) return;
      await blPage.ready;
      addShortcuts();
    })
    .catch(blReport);
})();
