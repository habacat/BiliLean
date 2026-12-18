// Observe the native MiniLogin mount and the player's notice container only.
(() => {
  'use strict';
  // Some player versions have no dedicated trial CTA. Require both the HD
  // offer and a login/trial action. Re-evaluate recycled rows on text changes.
  function watchOffers(signal) {
    let wrap;
    function mark() {
      for (const row of wrap.querySelectorAll('.bpx-player-toast-row')) {
        const item = row.querySelector(':scope > .bpx-player-toast-item');
        const text = item?.querySelector('.bpx-player-toast-text')?.textContent.replace(/\s/g, '') || '';
        const action = item?.querySelector(':scope > .bpx-player-toast-confirm')?.textContent || '';
        row.toggleAttribute(
          'data-bl-hd-offer',
          /登录/.test(text) && /高清|高画质|更高[清画]/.test(text) && /登录|试看|体验/.test(action)
        );
      }
    }
    const observer = new MutationObserver(mark);
    function bind() {
      const next = document.querySelector('.bpx-player-video-area .bpx-player-toast-wrap');
      if (!next || next === wrap) return;
      observer.disconnect();
      wrap = next;
      mark();
      observer.observe(wrap, { childList: true, subtree: true, characterData: true });
    }
    for (const event of ['loadedmetadata', 'playing'])
      document.addEventListener(event, bind, { capture: true, signal });
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    bind();
  }
  blPage.startup
    .then(async () => {
      const html = document.documentElement;
      if (!html.dataset.blTheme || document.contentType !== 'text/html') return;
      const scope = new AbortController();
      const { signal } = scope;
      let authorizedUntil = 0;
      const mask = '.bili-mini-mask';
      const trigger = '.header-avatar-unlogin-inner,.header-avatar-unlogin-entry';
      function activate(event) {
        if (!event.isTrusted || event.button !== 0 || event.defaultPrevented) return;
        const target = event.target;
        if (!target?.closest?.(trigger) && !target?.matches?.('.header-avatar-unlogin-wrap')) return;
        authorizedUntil = performance.now() + 8000;
      }
      window.addEventListener('click', activate, { capture: true, signal });
      document.dispatchEvent(new Event('bl-guest-start'));
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || changes.enabled?.newValue !== false) return;
        scope.abort();
        document.dispatchEvent(new Event('bl-guest-stop'));
      });
      await blPage.ready;
      if (signal.aborted || !document.body) return;
      if (
        html.hasAttribute('data-bl-video') &&
        (html.hasAttribute('data-bl-ads') || html.hasAttribute('data-bl-episode'))
      )
        watchOffers(signal);
      const pending = new Map();
      function handle(panel) {
        if (!panel.matches(mask) || !panel.isConnected || pending.has(panel)) return;
        if (authorizedUntil > performance.now()) {
          authorizedUntil = 0;
          panel.dataset.blManualLogin = '';
          return;
        }
        // Use the site's own cancel path, so it releases focus, scroll locks
        // and callbacks. Never resume a video that the visitor paused.
        function cancel() {
          const close = panel.querySelector('.bili-mini-close-icon');
          if (!close) return false;
          pending.get(panel)?.disconnect();
          pending.delete(panel);
          close.click();
          return true;
        }
        if (!cancel()) {
          const observer = new MutationObserver(cancel);
          pending.set(panel, observer);
          observer.observe(panel, { childList: true, subtree: true });
        }
      }
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.removedNodes) {
            if (node.nodeType !== 1 || !node.matches(mask)) continue;
            pending.get(node)?.disconnect();
            pending.delete(node);
            delete node.dataset.blManualLogin;
          }
          for (const node of record.addedNodes) if (node.nodeType === 1) handle(node);
        }
      });
      observer.observe(document.body, { childList: true });
      for (const panel of document.querySelectorAll('body > ' + mask)) handle(panel);
      signal.addEventListener(
        'abort',
        () => {
          observer.disconnect();
          for (const item of pending.values()) item.disconnect();
          pending.clear();
        },
        { once: true }
      );
    })
    .catch(blReport);
})();
