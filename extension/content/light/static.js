// The main response is delivered as text. Parse only into an inert template:
// never attach server nodes or execute inline handlers, scripts or preload hints.
function blStatic(kind, render) {
  if (blPage.kind !== kind || document.contentType !== 'text/plain') return;
  Promise.all([blPage.startup, blPage.settings, blPage.ready])
    .then(([, prefs]) => {
      const live = kind === 'liveDirectory' || kind === 'liveRoom';
      const enabled = live
        ? prefs.live
        : ['home', 'search', 'history'].includes(kind)
          ? prefs[kind]
          : prefs.fixed;
      if (!prefs.enabled || !enabled || !blConnected()) return blPage.original();
      const template = document.createElement('template');
      // History already uses a JSON endpoint. Even an A/B bootstrap without
      // HTML tags is sufficient. Fixed mode never inspects the main response.
      if (!prefs.fixed && (kind === 'home' || kind === 'search')) {
        const raw = document.body?.querySelector('pre')?.textContent;
        if (!raw || raw.length > 6000000 || !/<(?:html|head|body)\b/i.test(raw)) return blPage.original();
        template.innerHTML = raw;
      }
      const source = template.content;
      document.documentElement.lang = 'zh-CN';
      document.title =
        kind === 'history' ? '历史记录' : source.querySelector('title')?.textContent.trim() || '哔哩哔哩';
      const icon = document.createElement('link');
      icon.rel = 'icon';
      icon.href = 'https://www.bilibili.com/favicon.ico';
      document.head.append(icon);
      render(source, prefs);
      source.replaceChildren();
      document.documentElement.dataset.blReady = '';
    })
    .catch((error) => {
      blReport(error);
      blPage.original();
    });
}
