// The native MiniLogin panel is mounted directly below body. Watch only this
// boundary, never comment trees, player frames or form contents.
(() => {
  'use strict';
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
