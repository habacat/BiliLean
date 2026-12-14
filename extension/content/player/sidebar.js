(() => {
  'use strict';
  if (!location.pathname.startsWith('/video/')) return;
  blPage.startup
    .then(() => {
      const html = document.documentElement;
      if (!html.dataset.blTheme) return;
      const scope = new AbortController();
      const { signal } = scope;
      // Learn the native row size instead of accumulating a per-row offset
      // over hundreds of parts. Only one visible row is measured per list.
      const sizing = new ResizeObserver((entries) => {
        for (const { target, contentRect } of entries) {
          if (target.isConnected && contentRect.height > 0)
            target.parentElement.style.setProperty('--bl-part-height', contentRect.height + 'px');
        }
      });
      let sample;
      function measure() {
        const row = document.querySelector(
          '.video-pod__list > .video-pod__item:first-child,#multi_page .list-box > li:first-child'
        );
        if (sample === row) return;
        sizing.disconnect();
        sample = row;
        if (row) sizing.observe(row);
      }
      let current, toggle, route, first;
      const rootSelector = '.recommend-list-v1 > .rec-list';
      const key = () => location.pathname.replace(/\/$/, '');
      function refresh() {
        if (!current?.isConnected) return;
        const links = [...current.children].filter(
          (e) =>
            e.matches('.video-page-card-small') &&
            !e.querySelector('.game-card,a[href*="//cm.bilibili.com/"]') &&
            e.querySelector('a[href*="/video/"]')
        );
        const id = links[0]?.querySelector('a[href*="/video/"]')?.pathname;
        if (route !== key() || first !== id) current.removeAttribute('data-bl-expanded');
        first = id;
        route = key();
        const expanded = current.hasAttribute('data-bl-expanded');
        const extra = links.length - 12;
        if (extra <= 0) {
          toggle.remove();
          current.removeAttribute('data-bl-trim');
          return;
        }
        current.setAttribute('data-bl-trim', '');
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = expanded ? '收起推荐' : '展开其余 ' + extra + ' 个推荐';
        if (current.nextElementSibling !== toggle) current.after(toggle);
      }
      const observer = new MutationObserver(refresh);
      function attach() {
        measure();
        if (html.hasAttribute('data-bl-focus')) return;
        // Don't insert a sibling into the server tree before Vue hydrates it.
        if (
          document.getElementById('app') &&
          !document.querySelector('#biliMainHeader[data-v-app],.bili-header--mini')
        )
          return;
        const list = document.querySelector(rootSelector);
        if (list === current) return refresh();
        observer.disconnect();
        toggle?.remove();
        current = list;
        if (!list) return;
        toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'bl-more-videos';
        toggle.onclick = () => {
          const closing = !list.toggleAttribute('data-bl-expanded');
          refresh();
          if (closing) toggle.scrollIntoView({ block: 'nearest' });
        };
        observer.observe(list, { childList: true });
        refresh();
      }
      document.addEventListener(
        'animationstart',
        (e) => {
          if (e.animationName === 'bl-recommend-ready') attach();
          if (e.animationName === 'bl-parts-ready') measure();
        },
        { capture: true, signal }
      );
      document.addEventListener('bl-header-live', attach, { once: true, signal });
      window.addEventListener('load', attach, { once: true, signal });
      document.addEventListener('loadedmetadata', attach, { capture: true, signal });
      window.navigation?.addEventListener(
        'currententrychange',
        () => {
          if (route !== key()) attach();
        },
        { signal }
      );
      blPage.ready.then(() => {
        if (!signal.aborted) attach();
      });
      // Keep the native SPA switch. Warm only connections, never preload pages
      // or send playback/history requests for videos the user may not open.
      let warmed = 0;
      function intent(e) {
        if (
          html.hasAttribute('data-bl-focus') ||
          !e.isTrusted ||
          e.ctrlKey ||
          e.metaKey ||
          e.shiftKey ||
          e.altKey ||
          document.hidden ||
          navigator.connection?.saveData ||
          !e.target.closest?.('.rec-list .video-page-card-small a[href*="/video/"]')
        )
          return;
        if (Date.now() - warmed < 30000) return;
        warmed = Date.now();
        const hint = document.createElement('link');
        hint.rel = 'preconnect';
        hint.href = 'https://api.bilibili.com';
        document.head.append(hint);
        setTimeout(() => hint.remove(), 10000);
        document.dispatchEvent(new Event('bl-warm-stream'));
      }
      for (const type of ['pointerover', 'focusin', 'pointerdown'])
        document.addEventListener(type, intent, { passive: true, signal });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.enabled?.newValue === false) {
          scope.abort();
          observer.disconnect();
          sizing.disconnect();
          toggle?.remove();
        }
      });
    })
    .catch(blReport);
})();
