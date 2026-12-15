// The interactive room owns the video, sign-in, chat and follow controls.
// Only mount next to an identified native room header, never inside the video.
(() => {
  'use strict';
  if (
    document.contentType !== 'text/html' ||
    !/^\/[1-9]\d{0,18}\/?$/.test(location.pathname) ||
    blPage.params.get('bl_original') === '1'
  )
    return;
  Promise.all([blPage.startup, blPage.settings, blPage.ready])
    .then(([, prefs]) => {
      const root = document.documentElement;
      if (!prefs.enabled || !prefs.live || !root.dataset.blTheme || !blConnected()) return;
      const { link, node } = blCards;
      const tools = node('div');
      tools.id = 'bl-live-tools';
      const title = node('span', 'bl-room-title');
      const toggle = blLive.action('收起聊天');
      toggle.setAttribute('aria-controls', 'aside-area-vm');
      const pure = link(blLive.address('player'), '纯净播放');
      pure.title = '只看直播画面，使用浏览器播放器';
      const original = link(blLive.address('original'), '原版直播间');
      tools.append(title, toggle, pure, original);
      let shown = prefs.liveChat && !prefs.focus;
      const chat = (value) => {
        shown = value;
        root.toggleAttribute('data-bl-no-chat', !value);
        toggle.setAttribute('aria-expanded', String(value));
        toggle.textContent = value ? '收起聊天' : '展开聊天';
      };
      toggle.onclick = () => {
        chat(!shown);
        blStore({ liveChat: shown }).catch(blReport);
      };
      function heading() {
        const author = document.querySelector('#head-info-vm .anchor-username')?.textContent.trim();
        let name = document.title.replace(/\s*[-_]\s*哔哩哔哩直播.*$/, '').trim();
        if (author && name.endsWith(' - ' + author)) name = name.slice(0, -author.length - 3);
        title.textContent = name;
        title.title = name;
      }
      let timer;
      const scope = new AbortController();
      const observer = new MutationObserver(attach);
      const labels = new MutationObserver(heading);
      function attach() {
        if (scope.signal.aborted) return;
        const header = document.querySelector('.live-room-app #player-ctnr > #head-info-vm');
        if (!header || !document.getElementById('live-player-ctnr')) {
          if (!tools.isConnected) {
            delete root.dataset.blLiveRoom;
            delete root.dataset.blNoChat;
          }
          return;
        }
        pure.href = blLive.address('player');
        original.href = blLive.address('original');
        if (tools.parentElement === header && root.dataset.blLiveRoom !== undefined) return;
        observer.disconnect();
        clearTimeout(timer);
        header.append(tools);
        heading();
        root.dataset.blLiveRoom = '';
        chat(shown);
        // Vue can replace the SSR header on hydration. Observe the structural
        // boundaries only, never incoming chat messages or animation frames.
        for (const el of [
          header,
          header.parentElement,
          header.closest('.player-and-aside-area'),
          header.closest('.app-body'),
          header.closest('.app-content'),
          header.closest('.live-room-app'),
          document.body
        ])
          if (el) observer.observe(el, { childList: true });
        labels.disconnect();
        const label = document.head?.querySelector('title');
        if (label) labels.observe(label, { childList: true, subtree: true, characterData: true });
      }
      function stop() {
        scope.abort();
        clearTimeout(timer);
        observer.disconnect();
        labels.disconnect();
        tools.remove();
        delete root.dataset.blLiveRoom;
        delete root.dataset.blNoChat;
      }
      observer.observe(document.body, { childList: true, subtree: true });
      timer = setTimeout(() => observer.disconnect(), 15000);
      attach();
      document.addEventListener('loadedmetadata', attach, { capture: true, signal: scope.signal });
      window.addEventListener('pageshow', attach, { signal: scope.signal });
      window.addEventListener('popstate', attach, { signal: scope.signal });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || scope.signal.aborted) return;
        if (changes.enabled?.newValue === false || changes.live?.newValue === false) return stop();
        if (changes.liveChat) chat(changes.liveChat.newValue !== false);
      });
    })
    .catch(blReport);
})();
