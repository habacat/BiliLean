// Preload in the page world, so the native script tag can reuse the same
// request. A link created in the isolated world uses a different preload cache.
(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  // Match the site's classic script request (including its credentials mode).
  document.addEventListener(
    'bl-compat-start',
    () => {
      if (!location.pathname.startsWith('/video/') || document.hidden || navigator.connection?.saveData)
        return;
      const href = 'https://s1.hdslb.com/bfs/seed/laputa-header/bili-header.umd.js';
      function warm() {
        if (!document.head) return;
        observer.disconnect();
        if (document.querySelector('script[src*="/laputa-header/"],link[href*="/laputa-header/"]')) return;
        const hint = document.createElement('link');
        hint.rel = 'preload';
        hint.as = 'script';
        hint.href = href;
        document.head.append(hint);
      }
      const observer = new MutationObserver(warm);
      observer.observe(document.documentElement || document, { childList: true, subtree: true });
      warm();
    },
    { once: true }
  );
  // Only warm the site's own existing script. No execution, API requests,
  // custom element replacement or change to the site's hydration sequence.
  function warmComments() {
    if (
      !location.pathname.startsWith('/video/') ||
      document.hidden ||
      navigator.connection?.saveData ||
      !document.getElementById('commentapp') ||
      document.querySelector(
        'bili-comments,script[src*="/commentpc/bili-comments.js"],link[href*="/commentpc/bili-comments.js"]'
      )
    )
      return;
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'script';
    preload.fetchPriority = 'low';
    preload.href = 'https://s1.hdslb.com/bfs/seed/jinkela/commentpc/bili-comments.js';
    document.head.append(preload);
  }
  document.addEventListener(
    'bl-prepare-comments',
    () => {
      // Do not compete with startup scripts. Wait for the actual video app
      // before warming its comment component, and skip late/hidden loads.
      function afterLoad() {
        const root = document.getElementById('app');
        if (root?.__vue__) warmComments();
        else
          setTimeout(() => {
            if (document.getElementById('app')?.__vue__) warmComments();
          }, 800);
      }
      if (document.readyState === 'complete') afterLoad();
      else window.addEventListener('load', afterLoad, { once: true });
    },
    { once: true }
  );
})();
