// Page-local startup. Isolated-world modules share one immutable settings snapshot.
const blPage = (() => {
  'use strict';
  const www = location.hostname === 'www.bilibili.com';
  // Keep in sync with home.json. Login callbacks and other query strings stay native.
  const home =
    www &&
    /^https:\/\/www\.bilibili\.com\/([?]spm_id_from=[a-zA-Z0-9._-]+)?$/.test(location.href.split('#')[0]);
  const params = new URLSearchParams(location.search);
  const search =
    /^https:\/\/search\.bilibili\.com\/(all|video)\/?\?([^&]*&)*keyword=[^&]+/.test(
      location.href.split('#')[0]
    ) && !/(?:\?|&)bl_original=1(?:&|$)/.test(location.search);
  const historyPage =
    www &&
    /^\/history\/?$/.test(location.pathname) &&
    (!location.search || /^\?spm_id_from=[a-zA-Z0-9._-]+$/.test(location.search));
  const feed = location.hostname === 't.bilibili.com' && location.pathname === '/';
  const live = location.hostname === 'live.bilibili.com';
  const room = live && /^\/[1-9]\d{0,18}\/?$/.test(location.pathname);
  const directory =
    live && (location.pathname === '/' || /^\/p\/eden\/area-tags\/?$/.test(location.pathname));
  // These additional routes arrive as inert text only while their fixed
  // ruleset is enabled. Other paths keep the normal site, including sign-in.
  function fixedRoute() {
    if (document.contentType !== 'text/plain' || params.get('bl_original') === '1') return null;
    if (directory) return 'liveDirectory';
    if (room) return 'liveRoom';
    if (www && /^\/video\/(?:BV[a-zA-Z0-9]{10}|av\d+)\/?$/.test(location.pathname)) return 'watch';
    if (www && /^\/v\/popular\/all\/?$/.test(location.pathname)) return 'popular';
    if (www && /^\/list\/watchlater\/?$/.test(location.pathname)) return 'later';
    if (feed) return 'dynamic';
    if (location.hostname === 'space.bilibili.com') {
      if (/^\/\d+\/favlist\/?$/.test(location.pathname)) return 'favorites';
      if (/^\/\d+(?:\/upload(?:\/video)?)?\/?$/.test(location.pathname)) return 'uploads';
    }
    return null;
  }
  const root = new Promise((resolve) => {
    if (document.documentElement) return resolve(document.documentElement);
    const observer = new MutationObserver(() => {
      if (!document.documentElement) return;
      observer.disconnect();
      resolve(document.documentElement);
    });
    observer.observe(document, { childList: true });
  });
  let theme = 'night';
  function applyTheme(html, value) {
    theme = value;
    html.dataset.blTheme = theme;
    html.dataset.blPalette = theme === 'day' ? 'day' : 'night';
    const select = document.getElementById('bl-theme');
    if (select) select.value = theme;
  }
  const ready = new Promise((resolve) => {
    if (document.readyState !== 'loading') resolve();
    else document.addEventListener('DOMContentLoaded', resolve, { once: true });
  });
  function safeURL(value, host, path) {
    if (!value) return '';
    try {
      const u = new URL(value, 'https://www.bilibili.com/');
      if (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        host.test(u.hostname) &&
        path.test(u.pathname)
      )
        return u.href;
    } catch {}
    return '';
  }
  const previewAreas =
    '.popular-list .video-card, .upload-video-card, .bili-dyn-card-video, .bili-dyn-card-pgc, .bili-cover-card, .bili-video-card, .video-page-card-small .pic-box, .bili-live-card, .framepreview-box';
  function stopPreview(e) {
    if (e.target instanceof Element && e.target.closest(previewAreas)) e.stopImmediatePropagation();
  }
  function queueVideo(e) {
    if (!e.isTrusted || e.defaultPrevented || e.altKey || e.shiftKey) return;
    if (!(e.type === 'auxclick' ? e.button === 1 : e.button === 0 && (e.ctrlKey || e.metaKey))) return;
    const a = e.target.closest?.('a[href]');
    if (!a || a.hasAttribute('download')) return;
    const url = safeURL(blCleanVideoURL(a.href), /^www\.bilibili\.com$/, /^\/video\/(BV\w+|av\d+)\/?$/);
    if (!url || !blConnected()) return;
    const title =
      a.title ||
      a.closest('.bili-video-card,.video-page-card-small')?.querySelector('h3,.title')?.textContent ||
      a.textContent;
    e.preventDefault();
    e.stopImmediatePropagation();
    const fallback = () => window.open(url, '_blank', 'noopener');
    blMessage({ type: 'defer', url, title: title.trim().slice(0, 100) }).then((ok) => {
      if (!ok) fallback();
    }, fallback);
  }

  const playback = www && /^\/(video|list|bangumi\/play)\//.test(location.pathname);
  const kind = home ? 'home' : search ? 'search' : historyPage ? 'history' : fixedRoute();
  if (kind && document.contentType === 'text/plain')
    root.then((html) => html.setAttribute('data-bl-static', ''));
  const settings = blReadSettings(
    playback ? { speed: null } : {},
    home || (www && location.pathname.startsWith('/video/'))
  ).then(Object.freeze);
  function headerItems(html, value) {
    const hidden = Object.keys(value).filter((key) => !value[key]);
    html.dataset.blHideNav = hidden.join(' ');
  }
  const episodeOptions = {
    episodeLayout: 'data-bl-episode-layout',
    episodeRecommendations: 'data-bl-episode-recommendations',
    episodeShare: 'data-bl-episode-share',
    episodeChannel: 'data-bl-episode-channel'
  };
  function original() {
    const url = new URL(location.href);
    if (url.searchParams.get('bl_original') === '1') return;
    url.searchParams.set('bl_original', '1');
    location.replace(url.href);
  }
  const startup = Promise.all([settings, root]).then(([prefs, html]) => {
    if (!prefs.enabled || !blConnected()) return;
    if (live && (!prefs.live || params.get('bl_original') === '1' || (!kind && !room))) return;
    applyTheme(html, prefs.theme);
    headerItems(html, prefs.headerItems);
    if (playback) {
      html.dataset.blVideo = '';
      html.dataset.blCommentTheme = prefs.commentTheme;
      if (location.pathname.startsWith('/bangumi/play/')) {
        html.dataset.blEpisode = '';
        for (const [key, flag] of Object.entries(episodeOptions)) html.toggleAttribute(flag, prefs[key]);
      }
      html.toggleAttribute('data-bl-hide-progress', !prefs.fullscreenProgress);
      html.toggleAttribute('data-bl-hide-heatmap', !prefs.fullscreenHeatmap);
    }
    const stopCleaning = live ? () => {} : blInstallLinkCleanup();
    const previewEvents = new AbortController();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.enabled?.newValue === false || (live && changes.live?.newValue === false)) {
        stopCleaning();
        previewEvents.abort();
        window.removeEventListener('click', queueVideo, true);
        window.removeEventListener('auxclick', queueVideo, true);
        delete html.dataset.blTheme;
        delete html.dataset.blPalette;
        delete html.dataset.blHideNav;
        delete html.dataset.blVideo;
        delete html.dataset.blCommentTheme;
        delete html.dataset.blEpisode;
        for (const flag of Object.values(episodeOptions)) html.removeAttribute(flag);
        delete html.dataset.blAds;
        delete html.dataset.blFocus;
        delete html.dataset.blStill;
        delete html.dataset.blFeed;
        delete html.dataset.blSpace;
        html.removeAttribute('data-bl-hide-progress');
        html.removeAttribute('data-bl-hide-heatmap');
      } else if (html.dataset.blTheme) {
        if (playback && changes.commentTheme)
          html.dataset.blCommentTheme = blPreference('commentTheme', changes.commentTheme.newValue);
        if (html.hasAttribute('data-bl-episode')) {
          for (const [key, flag] of Object.entries(episodeOptions))
            if (changes[key]) html.toggleAttribute(flag, blPreference(key, changes[key].newValue));
          if (changes.focus) html.toggleAttribute('data-bl-focus', changes.focus.newValue === true);
          if (changes.ads) html.toggleAttribute('data-bl-ads', changes.ads.newValue !== false);
        }
        if (changes.theme) applyTheme(html, changes.theme.newValue);
        if (changes.headerItems) headerItems(html, blPreference('headerItems', changes.headerItems.newValue));
        if (playback && changes.fullscreenProgress)
          html.toggleAttribute('data-bl-hide-progress', changes.fullscreenProgress.newValue === false);
        if (playback && changes.fullscreenHeatmap)
          html.toggleAttribute('data-bl-hide-heatmap', changes.fullscreenHeatmap.newValue === false);
      }
    });
    if (kind && (prefs.fixed || live) && document.contentType === 'text/plain') html.dataset.blFixed = '';
    if (live) return;
    if (feed && prefs.feed && !params.has('bl_original') && !kind) html.dataset.blFeed = '';
    if (prefs.defer) {
      window.addEventListener('click', queueVideo, true);
      window.addEventListener('auxclick', queueVideo, true);
    }
    if (kind && document.contentType === 'text/plain') return;
    if (prefs.preview) {
      for (const type of ['mouseenter', 'mouseover', 'pointerenter', 'pointerover']) {
        window.addEventListener(type, stopPreview, {
          capture: true,
          passive: true,
          signal: previewEvents.signal
        });
      }
    }
    if (prefs.ads) html.dataset.blAds = '';
    if (prefs.preview) html.dataset.blStill = '';
    if (prefs.focus && playback) html.dataset.blFocus = '';
  });
  startup.catch(blReport).finally(async () => {
    if (!kind || document.contentType !== 'text/plain') (await root).dataset.blReady = '';
  });
  return Object.freeze({
    kind,
    params,
    ready,
    root,
    settings,
    startup,
    original,
    safeURL,
    applyTheme,
    get theme() {
      return theme;
    }
  });
})();
