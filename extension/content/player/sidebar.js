(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  if (!location.pathname.startsWith('/video/')) return;
  Promise.all([blPage.startup, blPage.settings])
    .then(([, prefs]) => {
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
      let current, toggle, reveal, route, first, match;
      let showAll = false;
      let records = new WeakMap();
      const rootSelector = '.recommend-list-v1 > .rec-list';
      const key = () => location.pathname.replace(/\/$/, '');
      function inspect(el) {
        const link = el.querySelector('a[href*="/video/"]');
        if (!link || el.querySelector('.game-card,a[href*="//cm.bilibili.com/"]')) return null;
        const item = { id: link.pathname };
        if (match) {
          const author = el.querySelector('.upname a');
          // The play count is the text after the play icon. The next icon
          // starts the danmaku counter, which must never be concatenated.
          const plays = el.querySelector('.playinfo .play')?.nextSibling;
          item.excluded = !!match({
            title: el.querySelector('.title')?.textContent,
            duration: el.querySelector('.duration')?.textContent,
            author: author?.querySelector('.name')?.textContent || author?.textContent,
            space: author?.href,
            views: plays?.nodeType === Node.TEXT_NODE ? plays.textContent : undefined
          });
        }
        return item;
      }
      function refresh() {
        if (!current?.isConnected) return;
        const links = [];
        for (const el of current.children) {
          if (!el.classList.contains('video-page-card-small')) continue;
          if (!records.has(el)) records.set(el, inspect(el));
          const item = records.get(el);
          if (item) links.push([el, item]);
          else el.removeAttribute('data-bl-filtered');
        }
        const id = links[0]?.[1].id;
        if (route !== key() || first !== id) {
          current.removeAttribute('data-bl-expanded');
          showAll = false;
        }
        first = id;
        route = key();
        let hidden = 0;
        for (const [el, item] of links) {
          if (item.excluded) hidden++;
          el.toggleAttribute('data-bl-filtered', !!item.excluded && !showAll);
        }
        if (hidden) {
          reveal.textContent = showAll ? '恢复推荐筛选' : '查看筛掉的 ' + hidden + ' 个推荐';
          reveal.setAttribute('aria-pressed', String(showAll));
          if (current.nextElementSibling !== reveal) current.after(reveal);
        } else reveal.remove();
        const expanded = current.hasAttribute('data-bl-expanded');
        const extra = links.length - (showAll ? 0 : hidden) - 12;
        if (extra <= 0) {
          toggle.remove();
          current.removeAttribute('data-bl-trim');
          return;
        }
        current.setAttribute('data-bl-trim', '');
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = expanded ? '收起推荐' : '展开其余 ' + extra + ' 个推荐';
        const after = hidden ? reveal : current;
        if (after.nextElementSibling !== toggle) after.after(toggle);
      }
      const observer = new MutationObserver((mutations) => {
        let dirty = false;
        for (const m of mutations) {
          if (m.target === current) {
            for (const el of m.addedNodes) records.delete(el);
            dirty = true;
            continue;
          }
          const target = m.target.nodeType === Node.ELEMENT_NODE ? m.target : m.target.parentElement;
          const row = target?.closest('.video-page-card-small');
          if (!row || row.parentElement !== current) continue;
          if (
            !match &&
            m.type !== 'attributes' &&
            ![...m.addedNodes, ...m.removedNodes].some(
              (el) =>
                el.nodeType === Node.ELEMENT_NODE &&
                (el.matches('a,.game-card') || el.querySelector('a,.game-card'))
            )
          )
            continue;
          records.delete(row);
          dirty = true;
        }
        if (dirty) refresh();
      });
      function observe() {
        observer.disconnect();
        records = new WeakMap();
        if (!current) return;
        observer.observe(current, {
          childList: true,
          subtree: true,
          characterData: !!match,
          attributeFilter: ['href']
        });
        refresh();
      }
      blRecommendations.watch(prefs, true, (matcher) => {
        match = matcher;
        showAll = false;
        observe();
      });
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
        reveal?.remove();
        current = list;
        if (!list) return;
        showAll = false;
        reveal = document.createElement('button');
        reveal.type = 'button';
        reveal.className = 'bl-reveal-videos';
        reveal.onclick = () => {
          showAll = !showAll;
          list.toggleAttribute('data-bl-expanded', showAll);
          refresh();
          if (showAll) list.querySelector('.video-page-card-small')?.scrollIntoView({ block: 'nearest' });
        };
        toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'bl-more-videos';
        toggle.onclick = () => {
          const closing = !list.toggleAttribute('data-bl-expanded');
          refresh();
          if (closing) toggle.scrollIntoView({ block: 'nearest' });
        };
        observe();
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
          reveal?.remove();
        }
      });
    })
    .catch(blReport);
})();
