(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  const playback =
    location.hostname === 'www.bilibili.com' && /^\/(video|list|bangumi\/play)\//.test(location.pathname);
  const community = ['space.bilibili.com', 't.bilibili.com'].includes(location.hostname);
  if (!playback && !community) return;

  // The site's comment components use open shadow trees. Share parsed styles
  // across all instances, and only watch the boundaries that can add threads.
  const rules = {
    'bili-comments': `
      #contents { padding-top:16px }
      #feed { counter-reset:bl-post }
      #feed > bili-comment-thread-renderer { counter-increment:bl-post }
      bili-comment-thread-renderer {
        display:block; position:relative; border-top:1px solid var(--bl-edge);
        background:linear-gradient(to right,var(--bl-panel) var(--bl-rail),transparent var(--bl-rail));
      }
      #feed > bili-comment-thread-renderer::before {
        content:'#' counter(bl-post,decimal-leading-zero);
        position:absolute; top:7px; right:12px; color:var(--bl-soft);
        font:12px/20px var(--bl-mono); pointer-events:none; z-index:1
      }
      bili-comment-thread-renderer:not(:focus-within) {
        content-visibility:auto;
        contain-intrinsic-block-size:auto 110px;
      }
      bili-comment-thread-renderer:has([slot="editor"]) { content-visibility:visible }
    `,
    'bili-comments-header-renderer': `
      #navbar { border-block:1px solid var(--bl-edge); background:var(--bl-panel);
        height:42px; padding:0 14px; margin-bottom:14px }
      #title h2 { font-size:16px; font-weight:600; color:var(--bl-ink) }
      #title #count { font:13px var(--bl-mono); color:var(--bl-soft); margin-left:10px }
      #sort-actions { margin-left:auto }
      #sort-actions.hot bili-text-button:first-child,#sort-actions.time bili-text-button:last-child { --_label-text-color:var(--bl-signal) }
      #notice,#operation-card { display:none !important }
      #commentbox { transition:none }
    `,
    'bili-comment-thread-renderer': `
      #div { margin:0; padding:0; border:0 }
      #replies { padding-bottom:0 }
    `,
    'bili-comment-renderer': `
      #body { box-sizing:border-box; padding:7px var(--bl-inset) 6px calc(var(--bl-rail) + var(--bl-inset)); min-height:66px }
      #user-avatar { left:calc((var(--bl-rail) - 48px) / 2); top:5px; transform:scale(.65); transform-origin:top center }
      #header { position:absolute; left:5px; top:37px; width:calc(var(--bl-rail) - 10px); text-align:center; margin:0 }
      #main { min-width:0 }
      #content { box-sizing:border-box; line-height:1.5; padding-right:38px; color:var(--bl-ink); overflow-wrap:anywhere }
      #content #top { color:var(--bl-signal); border-color:var(--bl-signal); border-radius:2px; margin-right:6px;
        white-space:nowrap; writing-mode:horizontal-tb; min-width:max-content }
      #footer { padding-top:1px }
      #pictures img { border-radius:3px }
      @container bl-comments (max-width:650px) {
        #body { padding:12px var(--bl-inset); min-height:0 }
        #user-avatar { left:8px; top:9px; transform:scale(.62) }
        #header { width:auto; position:static; text-align:left; margin:0 36px 9px }
        #content { padding-right:0 }
      }

      #ornament, bili-comment-user-sailing-card, #user-sailing-card,
      bili-comment-user-medal, .user-sailing-card { display:none !important }
      #user-avatar, #user-avatar bili-avatar { animation:none !important; transition:none !important }
    `,
    'bili-comment-user-info': `
      :host { max-width:100% }
      #info { max-width:100%; justify-content:center; flex-wrap:nowrap; min-width:0 } #user-up { flex:none }
      #user-name { max-width:100%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
      #user-name a { background-image:none !important; color:var(--bl-signal) !important;
        -webkit-text-fill-color:currentColor !important; font-size:13px; font-weight:550 }
      #user-level, #user-fans-medal, #user-medal, #user-sailing-card, #user-vip,
      bili-comment-user-sailing-card, bili-comment-user-medal { display:none !important }
    `,
    'bili-avatar': `
      #canvas .layers > .layer:not(:first-child),
      .layer:has(img[src*="/bfs/garb/"],source[srcset*="/bfs/garb/"]),
      .pendant, .pendant-wrap { display:none !important }
      #canvas .layer { transition:none !important; animation:none !important }
    `,
    'bili-comment-action-buttons-renderer': `
      :host { font-size:12px; color:var(--bl-soft) }
      #pubdate[data-bl-region]::after {
        content:attr(data-bl-region); margin-inline-start:10px; color:var(--bl-soft);
        font:12px/1.35 var(--bl-font); white-space:nowrap;
      }
      #pubdate,#count { font-family:var(--bl-mono); font-variant-numeric:tabular-nums }
      button { transition:none !important }
    `,
    'bili-comment-reply-renderer': `
      #body { border-radius:0; padding:4px 6px 4px 33px; border-bottom:1px dotted var(--bl-edge) }
      #main { line-height:1.65; color:var(--bl-ink) }
      #user-avatar { left:2px; top:4px }
    `,
    'bili-comment-replies-renderer': `
      #expander { padding:0 var(--bl-inset) 0 calc(var(--bl-rail) + var(--bl-inset)); margin-top:0 }
      #expander:has(bili-comment-reply-renderer,#view-more,#pagination) { padding-bottom:6px }
      #expander:not(:has(bili-comment-reply-renderer,#view-more,#pagination,#spinner)) { padding:0; margin:0 }
      #expander-contents { border:0; padding:0 0 0 14px }
      #view-more { font-size:12px; padding-top:4px }
      #view-more bili-text-button { --_label-text-color:var(--bl-signal) }

      bili-comment-reply-renderer:not(:focus-within) {
        content-visibility:auto; contain-intrinsic-block-size:auto 56px;
      }
    `
  };
  const fontRule =
    ':host, :where(div,span,p,a,h2,button,input,textarea,time,li,label,strong,em) { font-family:var(--bl-font) !important }';
  // The open bracket belongs to the quoted material, never the entire post.
  const forumBracket = `
    content:""; position:absolute; left:5px; inset-block:0; width:7px; box-sizing:border-box;
    border:1px solid var(--bl-forum-ink); border-right:0; pointer-events:none;
  `;
  // Keep the site's nodes and handlers. In forum mode the post and reply
  // footers share the author's flex line so the real date can move up.
  const layouts = {
    forum: {
      'bili-comments': `
        #contents { background:transparent; margin-top:16px; padding:0 }
        bili-comment-thread-renderer { background:none; border:0; padding-bottom:12px }
        #feed > bili-comment-thread-renderer::before { content:none }
      `,
      'bili-comments-header-renderer': `
        #navbar { background:none; border:0; padding:0 10px; margin-bottom:8px }
        #sort-actions .sort-div { display:none }
        #sort-actions.hot bili-text-button:first-child,#sort-actions.time bili-text-button:last-child {
          --_label-text-color:var(--bl-forum-link);
        }
        #user-avatar img { border-radius:0 }
      `,
      'bili-comment-renderer': `
        #body { padding:var(--bl-forum-top) var(--bl-inset) 0 var(--bl-post-indent); min-height:0 }
        #user-avatar { top:var(--bl-forum-top); left:var(--bl-inset); width:48px; height:48px;
          transform:scale(var(--bl-forum-scale)); transform-origin:top left; overflow:hidden; border-radius:0 }
        #main { display:flex; flex-wrap:wrap; align-items:center; position:relative }
        #header { position:static; width:auto; min-width:0; max-width:100%; margin:0 var(--bl-forum-gap) 0 0;
          display:flex; align-items:center; text-align:left; order:-2; line-height:var(--bl-forum-line) }
        #footer, #footer > bili-comment-action-buttons-renderer { display:contents }
        #content { flex:0 0 100%; min-width:0; padding:0 0 6px; font-size:var(--bl-forum-size);
          line-height:var(--bl-forum-line); color:var(--bl-forum-ink) }
        #content #top { display:inline-block; width:max-content; height:auto; color:var(--bl-forum-link);
          border:none; padding:0; top:0; letter-spacing:0; font:600 13px/1 var(--bl-font); vertical-align:1px }
        #pictures { max-width:100%; margin-top:12px }
        #tags { flex-basis:100% }
      `,
      'bili-comment-action-buttons-renderer': `
        #pubdate { order:-1; max-width:100%; color:var(--bl-forum-ink); white-space:normal;
          font:700 var(--bl-forum-size)/var(--bl-forum-line) var(--bl-font) !important }
        #pubdate[data-bl-full-date] { text-indent:-5ch; overflow:hidden }
        #pubdate[data-bl-region]::after { color:var(--bl-forum-dim); font-weight:400; display:inline-block;
          text-indent:0; margin-left:var(--bl-forum-gap); font-size:13px; vertical-align:middle }
        #like { margin-left:0 }
        :host { color:var(--bl-forum-dim) }
        button { color:var(--bl-forum-dim) }
        button:is(:hover,:focus-visible) { color:var(--bl-forum-link) }
      `,
      'bili-rich-text': `
        :host, #contents { font-size:var(--bl-forum-size) !important; line-height:var(--bl-forum-line) !important;
          color:var(--bl-forum-ink); overflow-wrap:anywhere }
        :host, #contents, #contents :is(a,span,blockquote) {
          letter-spacing:0; word-spacing:0; font-kerning:none; font-variant-ligatures:none;
          text-autospace:no-autospace; text-spacing-trim:space-all }
        #contents a { color:inherit; font-size:1em }
        #contents a:is(:hover,:focus-visible) { color:var(--bl-forum-link); text-decoration:underline }
        #contents > :is(blockquote,a[data-type="link"]:last-child) {
          position:relative; display:block; width:fit-content; max-width:100%; box-sizing:border-box;
          padding:0 0 0 var(--bl-quote-inset); border:0; margin:0; color:inherit; overflow-wrap:anywhere }
        #contents > blockquote { margin-bottom:var(--bl-forum-line) }
        #contents > a[data-type="link"]:last-child { margin-top:.35em; word-break:break-all }
        #contents > :is(blockquote,a[data-type="link"]:last-child)::before { ${forumBracket} }
      `,
      'bili-comment-user-info': `
        #info { display:flex; justify-content:flex-start; vertical-align:top }
        #user-name { white-space:normal; overflow-wrap:anywhere; line-height:var(--bl-forum-line) }
        #user-name a { display:block; color:var(--bl-forum-ink) !important; font-size:var(--bl-forum-size);
          line-height:var(--bl-forum-line); font-weight:700 }
        #user-name a:hover { text-decoration:underline }
      `,
      'bili-avatar': `
        #canvas .layer, .layer-res, picture, img { border-radius:0 !important; clip-path:none !important }
        #canvas .layers > .layer:first-child, #canvas .layer-res { width:48px !important; height:48px !important }
      `,
      'bili-comment-replies-renderer': `
        #expander { padding:0 var(--bl-inset) 0 var(--bl-post-indent) }
        #expander:has(bili-comment-reply-renderer,#view-more,#pagination) { padding-block:4px 6px }
        #expander-contents { padding:0; border:0; background:none }
        #view-more { color:var(--bl-forum-dim); font-size:13px }
        #view-more bili-text-button { --_label-text-color:var(--bl-forum-link) }
      `,
      'bili-comment-reply-renderer': `
        #body { position:relative; display:flex; align-items:center; flex-wrap:wrap; border:0;
          padding:14px 0 6px calc(var(--bl-quote-inset) + var(--bl-reply-indent));
          --bl-forum-size:14px; --bl-forum-line:22px }
        #body::before { ${forumBracket} inset-block:14px 6px }
        #user-avatar { top:14px; left:var(--bl-quote-inset) }
        #user-avatar, #user-avatar img { width:32px; height:32px; border-radius:0 !important }
        #main, #footer, #footer > bili-comment-action-buttons-renderer { display:contents }
        #main > bili-comment-user-info { order:-2; min-width:0; margin-right:var(--bl-forum-gap) }
        #main > bili-rich-text { flex:0 0 100%; min-width:0; padding:0 0 6px; overflow-wrap:anywhere }
      `
    },
    compact: {
      'bili-comments': `
        #contents { padding-top:8px }
        bili-comment-thread-renderer { background:none }
        #feed > bili-comment-thread-renderer::before { top:4px }
      `,
      'bili-comment-renderer': `
        #body { padding:4px var(--bl-inset) 3px var(--bl-post-indent); min-height:0 }
        #user-avatar { left:var(--bl-inset); top:4px; transform:scale(.58); transform-origin:top left }
        #main { display:grid; grid-template-columns:fit-content(24%) minmax(0,1fr); column-gap:10px }
        #header { position:static; width:auto; margin:0; min-width:0; text-align:left }
        #content { padding:2px 36px 1px 0; line-height:1.45; min-width:0 }
        #footer, #tags { grid-column:1/-1; padding-top:0 }
        @container bl-comments (max-width:500px) {
          #main { display:block }
          #header { margin-right:36px }
          #content { padding-right:0 }
        }
      `,
      'bili-comment-user-info': '#user-name { white-space:normal; overflow-wrap:anywhere }',
      'bili-comment-replies-renderer': `
        #expander { padding-left:var(--bl-post-indent) }
        #expander-contents { padding-left:9px }
      `,
      'bili-comment-reply-renderer': `
        #body { padding-block:2px }
        #user-avatar { top:2px }
      `
    },
    reading: {
      'bili-comments': `
        bili-comment-thread-renderer { background:none }
        #feed > bili-comment-thread-renderer::before { top:21px }
      `,
      'bili-comment-renderer': `
        #body { padding:18px var(--bl-inset) 12px }
        #user-avatar { left:var(--bl-inset); top:15px; transform:scale(.75); transform-origin:top left }
        #header { position:static; text-align:left; margin:0 40px 13px var(--bl-author-indent); width:auto }
        #content { padding:0; line-height:1.9; letter-spacing:.025em }
        #footer { padding-top:8px }
      `,
      'bili-comment-user-info': '#user-name a { font-size:15px; font-weight:600 }',
      'bili-comment-replies-renderer': `
        #expander { padding-inline:var(--bl-inset) }
        #expander:has(bili-comment-reply-renderer,#view-more,#pagination) { padding-bottom:18px }
        #expander-contents { background:var(--bl-panel); padding:4px 14px; border:0 }
      `,
      'bili-comment-reply-renderer': `
        #body { padding-block:9px; border-bottom-style:solid }
        #user-avatar { top:9px }
        #main { line-height:1.8 }
      `
    }
  };
  const withoutFaces = {
    'bili-comment-renderer': `
      #user-avatar { display:none !important }
      #header { top:7px; width:calc(var(--bl-rail) - 16px); left:8px; text-align:left }
      #body { min-height:0 }
      @container bl-comments (max-width:650px) {
        #header { width:auto; margin:0 38px 5px 0 }
      }
    `,
    'bili-comment-reply-renderer': '#user-avatar { display:none !important } #body { padding-left:0 }',
    'bili-comments-header-renderer': '#user-avatar { display:none !important }',
    'bili-comment-box': '#user-avatar { display:none !important }',
    'bili-comment-user-info':
      '#info { justify-content:flex-start } #user-name { white-space:normal; overflow-wrap:anywhere }'
  };
  const sheets = new Map();
  let layout;
  function paint(name, sheet) {
    sheet.replaceSync(
      fontRule +
        (rules[name] || '') +
        (!showAvatars ? withoutFaces[name] || '' : '') +
        (layout?.[name] || '') +
        (name === 'bili-comments' && guestReading
          ? `
          #contents > #limit-mask:has(> #limit-mask-tip) { display:none !important }
          #contents:has(> #limit-mask > #limit-mask-tip) + #end { display:none !important }
        `
          : '') +
        ':host([data-bl-filtered]){display:none !important}'
    );
  }
  function setLayout(key, faces = showAvatars) {
    const next = layouts[key];
    if (next === layout && faces === showAvatars) return;
    layout = next;
    showAvatars = faces;
    for (const [name, sheet] of sheets) paint(name, sheet);
  }
  const branches = new Set([
    'bili-comments',
    'bili-comment-thread-renderer',
    'bili-comment-renderer',
    'bili-comment-replies-renderer',
    'bili-comment-reply-renderer',
    'bili-comment-box',
    'bili-comments-header-renderer'
  ]);
  const selectors = [
    ...new Set([
      ...branches,
      ...Object.keys(rules),
      'bili-rich-text',
      'bili-comment-rich-textarea',
      'bili-text-button'
    ])
  ].join(',');
  const visited = new WeakSet();
  let guestReading = false;
  let showRegions = false;
  let showAvatars = false;
  // Only expand nested shadow trees when a thread approaches the viewport.
  // The outer list owns height estimates and numbering even for deferred rows.
  const pendingThreads = new WeakSet();
  // A resize (including the site's floating player) can expose many rows at
  // once. Always finish visible rows first, and bound speculative work per frame.
  const ahead = new Set();
  let scheduled = false;
  function drain() {
    scheduled = false;
    const deadline = performance.now() + 2;
    for (const thread of ahead) {
      ahead.delete(thread);
      if (thread.isConnected) styleTree(thread);
      if (performance.now() >= deadline) break;
    }
    if (ahead.size) schedule();
  }
  function schedule() {
    if (!scheduled && ahead.size) {
      scheduled = true;
      requestAnimationFrame(drain);
    }
  }
  const near = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting, boundingClientRect: box } of entries) {
        if (!isIntersecting || !target.isConnected) continue;
        near.unobserve(target);
        pendingThreads.delete(target);
        // IntersectionObserver already measured the row. Avoid a layout read.
        if (box.bottom >= 0 && box.top <= window.innerHeight) styleTree(target);
        else ahead.add(target);
      }
      schedule();
    },
    { rootMargin: '800px 0px' }
  );
  function decorate(host) {
    if (!showAvatars && host.localName === 'bili-avatar') return;
    if (host.localName !== 'bili-comment-thread-renderer') return styleTree(host);
    if (!host.shadowRoot || visited.has(host.shadowRoot) || pendingThreads.has(host) || ahead.has(host))
      return;
    pendingThreads.add(host);
    near.observe(host);
  }
  let skipGoods = true,
    matches = () => false;
  const boundComments = new WeakMap();
  function filterReply(host) {
    const row = host.localName === 'bili-comment-renderer' ? host.getRootNode().host : host;
    if (!row) return;
    const apply = (message, goods) => {
      if (typeof message !== 'string') return;
      const hidden =
        (skipGoods && (goods || /https?:\/\/gaoneng\.bilibili\.com\/tetris/i.test(message))) ||
        matches(message);
      row.toggleAttribute('data-bl-filtered', !!hidden);
    };
    host.addEventListener('bl-reply-content', (event) => {
      try {
        const [message, goods] = JSON.parse(event.detail);
        apply(message, goods === true);
      } catch {}
    });
    const check = () => {
      const content = host.shadowRoot.querySelector('#content,bili-rich-text');
      if (content)
        apply(content.textContent, !!content.querySelector('a[href*="//gaoneng.bilibili.com/tetris"]'));
      host.dispatchEvent(new Event('bl-check-reply', { bubbles: true, composed: true }));
    };
    boundComments.set(host, check);
    check();
  }
  function updateFilters(prefs) {
    skipGoods = prefs.enabled && prefs.blockGoodsComments !== false;
    try {
      matches = blFilters(prefs.enabled ? prefs.commentFilters : '');
    } catch {
      matches = () => false;
    }
    document.documentElement?.toggleAttribute(
      'data-bl-no-goods',
      prefs.enabled && prefs.blockGoodsFeed !== false
    );
  }
  // The tab's image rule can leave a cached one-pixel placeholder. Once
  // disabled, reselect only that avatar, leaving real images and text alone.
  function restoreAvatar(tree) {
    const face = tree.querySelector('#user-avatar bili-avatar');
    if (face) decorate(face);
    const img = face?.shadowRoot?.querySelector('picture img') || tree.querySelector('#user-avatar img');
    if (!img || img.naturalWidth !== 1) return;
    const url = blPage.safeURL(img.currentSrc, /^i[012]\.hdslb\.com$/, /^\/bfs\/face\//);
    if (!url || /[?#]/.test(url)) return;
    const source = [...img.parentElement.querySelectorAll('source')].find(
      (s) => s.srcset === url || s.srcset === url.replace(/^https:/, '')
    );
    // An empty query separates this request from the cached redirect.
    if (source) source.srcset = url + '?';
    else if (img.src === url) img.src = url + '?';
  }
  function revisit(root, facesOnly = false) {
    for (const el of root.querySelectorAll(
      'bili-comments,bili-comment-thread-renderer,bili-comment-renderer,bili-comment-replies-renderer,bili-comment-reply-renderer'
    )) {
      if (!el.shadowRoot || !visited.has(el.shadowRoot)) continue;
      if (facesOnly) {
        if (boundComments.has(el)) restoreAvatar(el.shadowRoot);
      } else boundComments.get(el)?.();
      revisit(el.shadowRoot, facesOnly);
    }
  }
  function styleTree(host) {
    const tree = host.shadowRoot;
    if (!tree || visited.has(tree)) return;
    visited.add(tree);
    const name = host.localName;
    if (name === 'bili-comment-renderer' || name === 'bili-comment-reply-renderer') filterReply(host);
    if ((showRegions || playback) && name === 'bili-comment-action-buttons-renderer') {
      host.dispatchEvent(
        new CustomEvent('bl-region-comment', { composed: true, bubbles: true, detail: showRegions })
      );
    }
    if (
      name === 'bili-comment-thread-renderer' ||
      rules[name] ||
      withoutFaces[name] ||
      name === 'bili-rich-text' ||
      name === 'bili-comment-rich-textarea' ||
      name === 'bili-text-button'
    ) {
      if (!sheets.has(name)) {
        const sheet = new CSSStyleSheet();
        paint(name, sheet);
        sheets.set(name, sheet);
      }
      tree.adoptedStyleSheets.push(sheets.get(name));
    }
    if (!branches.has(name)) return;
    observer.observe(tree, { childList: true, subtree: true });
    tree.querySelectorAll(selectors).forEach(decorate);
  }
  // Nested shadows are separate DOM trees. Ignore text, attribute and media changes.
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (node.nodeType !== 1 || node.isConnected) continue;
        ahead.delete(node);
        if (pendingThreads.delete(node)) near.unobserve(node);
        if (node.childElementCount)
          for (const child of node.querySelectorAll('bili-comment-thread-renderer')) {
            ahead.delete(child);
            if (pendingThreads.delete(child)) near.unobserve(child);
          }
      }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected) continue;
        if (node.matches(selectors)) decorate(node);
        if (node.childElementCount) node.querySelectorAll(selectors).forEach(decorate);
      }
    }
  });
  blPage.settings
    .then(async (prefs) => {
      if (!prefs || !blConnected()) return;
      const { enabled, regions } = prefs;
      let choice = prefs.avatars;
      let theme = playback ? prefs.commentTheme : 'standard';
      showAvatars = choice ?? theme === 'forum';
      blMessage({ type: 'videoImages', enabled, avatars: showAvatars }).catch(() => {});
      if (!enabled) return;
      await blPage.root;
      updateFilters(prefs);
      guestReading = true;
      if (playback) setLayout(prefs.commentTheme);
      chrome.storage.onChanged.addListener(async (changes, area) => {
        if (area !== 'local') return;
        if (changes.enabled) {
          guestReading = changes.enabled.newValue !== false;
          const sheet = sheets.get('bili-comments');
          if (sheet) paint('bili-comments', sheet);
          if (!guestReading) setLayout('standard');
        }
        if (changes.avatars || (playback && changes.commentTheme) || changes.enabled) {
          if (changes.avatars) choice = blPreference('avatars', changes.avatars.newValue);
          if (playback && changes.commentTheme)
            theme = blPreference('commentTheme', changes.commentTheme.newValue);
          const faces = !guestReading || (choice ?? theme === 'forum');
          const changed = faces !== showAvatars;
          setLayout(guestReading ? theme : 'standard', faces);
          document.documentElement.toggleAttribute('data-bl-no-faces', !faces);
          if (changed)
            blMessage({ type: 'videoImages', enabled: guestReading, avatars: faces })
              .then((ok) => {
                if (ok && faces && showAvatars) revisit(document, true);
              })
              .catch(() => {});
        }
        if (!(
          changes.enabled ||
          changes.blockGoodsComments ||
          changes.commentFilters ||
          changes.blockGoodsFeed
        ))
          return;
        try {
          updateFilters(await blReadSettings({}, false));
          revisit(document);
        } catch (e) {
          blReport(e);
        }
      });
      if (community) {
        const post = (el) => el.dispatchEvent(new Event('bl-check-post', { bubbles: true }));
        document.addEventListener(
          'animationstart',
          (e) => {
            if (e.animationName === 'bl-goods-post') post(e.target);
          },
          true
        );
        document.querySelectorAll('.bili-dyn-list__item,.bili-dyn-item').forEach(post);
      }
      showRegions = !!regions;
      if (playback && !prefs.focus) document.dispatchEvent(new Event('bl-prepare-comments'));
      if (showRegions && (playback || location.hostname === 'space.bilibili.com')) {
        if (playback) {
          document.addEventListener('bl-author-reply', (e) => {
            const name = e.target;
            if (!name.matches?.('.up-info__detail a.up-name')) return;
            const uid = name.href.match(/^https:\/\/space\.bilibili\.com\/(\d+)(?:[/?]|$)/)?.[1];
            if (!uid) return;
            blMessage({
              type: 'rememberUpReply',
              uid,
              text: name.closest('.up-detail-top')?.dataset.blRegion,
              timestamp: e.detail
            }).catch(() => {});
          });
        } else {
          // Keep the source visible when opening the same uploader's space in a new tab.
          let last;
          const fromReply = () => {
            const uid = location.pathname.match(/^\/(\d+)(?:\/|$)/)?.[1];
            if (!uid || uid === last) return;
            last = uid;
            const html = document.documentElement;
            html.style.removeProperty('--bl-up-comment');
            blMessage({ type: 'upReply', uid })
              .then((text) => {
                if (text && uid === last) html.style.setProperty('--bl-up-comment', JSON.stringify(text));
              })
              .catch(() => {});
          };
          if (document.documentElement) fromReply();
          else document.addEventListener('DOMContentLoaded', fromReply, { once: true });
          window.navigation?.addEventListener('currententrychange', fromReply);
        }
        document.dispatchEvent(new Event('bl-region-page'));
      }
      // Keep compact in-feed replies inside dynamic cards. Apply only the decoration cleanup.
      if (community) {
        rules['bili-comments'] =
          'bili-comment-thread-renderer:not(:focus-within) { content-visibility:auto; contain-intrinsic-block-size:auto 140px }';
        rules['bili-comments-header-renderer'] = '#notice,#operation-card{ display:none !important }';
        rules['bili-comment-thread-renderer'] = '';
        rules['bili-comment-renderer'] = '#ornament,bili-comment-user-sailing-card{display:none!important}';
        rules['bili-comment-reply-renderer'] = '';
        rules['bili-comment-replies-renderer'] = '';
        for (const key of ['bili-comment-renderer', 'bili-comment-reply-renderer'])
          withoutFaces[key] = '#user-avatar{display:none!important} #body{padding-left:0!important}';
        withoutFaces['bili-comment-replies-renderer'] = '#expander{padding-left:18px!important}';
        delete withoutFaces['bili-comments-header-renderer'];
      }
      rules['bili-comment-renderer'] += `
      /* The site can keep #body.light in night mode. Override only populated
         comment labels, leaving the original per-label colors in day mode. */
      #tags > .tag:not(:empty) {
        background-color:var(--bl-hover,var(--bili-comment-tag-bg));
        color:var(--bl-secondary,var(--bili-comment-tag-color));
        padding:3px 6px; line-height:1.35; border-radius:3px;
      }
      #tags > .tag:empty { display:none }
    `;
      // Listen on the actual comments mount, outside the stream of animation
      // events produced by moving danmaku. Other page types use the fallback.
      let boundary;
      function upgraded(e) {
        if (e.animationName === 'bl-comments-ready' && e.target.localName === 'bili-comments')
          decorate(e.target);
      }
      function connect() {
        const mount = (playback && document.getElementById('commentapp')) || document;
        if (boundary === mount && mount !== document) return;
        if (boundary !== mount) {
          boundary?.removeEventListener('animationstart', upgraded, true);
          boundary = mount;
          boundary.addEventListener('animationstart', upgraded, true);
        }
        mount.querySelectorAll('bili-comments').forEach(decorate);
      }
      if (playback) {
        blPage.ready.then(connect).catch(blReport);
        window.addEventListener('pageshow', connect);
        document.addEventListener('loadedmetadata', connect, true);
        window.navigation?.addEventListener('currententrychange', () => requestAnimationFrame(connect));
      }
      const init = () => {
        document.documentElement.toggleAttribute('data-bl-no-faces', !showAvatars);
        connect();
      };
      if (document.documentElement) init();
      else document.addEventListener('DOMContentLoaded', init, { once: true });
    })
    .catch(blReport);
})();
