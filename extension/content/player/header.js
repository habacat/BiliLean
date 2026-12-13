(() => {
  'use strict';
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
