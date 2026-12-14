/* Only public playback pages. Never touch search filters, API queries or signed media URLs. */
const blCleanVideoURL = (() => {
  // pack.py uses the same names for the pre-request navigation rule.
  const remove = new Set(
    `
    spm_id_from spm_id spm spmid from_spmid from_spm from_spm_id from_spm_id_from
    vd_source bsource from from_source from_channel from_videopage fromsearch search_source
    trackid track_id tracking_id session_id sessionid visit_id seid request_id
    share_source share_medium share_plat share_session_id share_tag share_times share_from
    share_id share_origin share_channel share_uid share_type share_token unique_k
    bbid buvid plat_id timestamp up_id mid is_story_h5 bili_share_source
    utm_source utm_medium utm_campaign utm_term utm_content utm_id gclid fbclid msclkid
  `
      .trim()
      .split(/\s+/)
  );
  const playback =
    /^\/(?:video\/(?:BV\w+|av\d+)|bangumi\/play\/(?:ep|ss)\d+|cheese\/play\/(?:ep|ss)\d+|list\/(?:watchlater|\d+)(?:\/[^/?#]+)*)\/?$/i;
  return (href) => {
    if (typeof href !== 'string' || !href.includes('?')) return href;
    let url;
    try {
      url = new URL(href);
    } catch {
      return href;
    }
    if (
      url.origin !== 'https://www.bilibili.com' ||
      url.username ||
      url.password ||
      !playback.test(url.pathname)
    )
      return href;
    // Keep original encoding, order, repeated keys and the fragment intact.
    const query = url.search
      .slice(1)
      .split('&')
      .filter((part) => {
        if (!part) return false;
        const split = part.indexOf('=');
        let key = split < 0 ? part : part.slice(0, split);
        try {
          key = decodeURIComponent(key).toLowerCase();
        } catch {
          return true;
        }
        return !remove.has(key) && !/^(?:utm_|spm_id_|share_session_)/.test(key);
      })
      .join('&');
    url.search = query;
    return url.href;
  };
})();

function blInstallLinkCleanup() {
  const controller = new AbortController();
  const options = { capture: true, passive: true, signal: controller.signal };
  function cleanAnchor(a) {
    if (!a || a.hasAttribute('download')) return;
    const before = a.href,
      after = blCleanVideoURL(before);
    if (before !== after) a.href = after;
  }
  function cleanTarget(event) {
    let a = event.target.closest?.('a[href*="?"]');
    if (!a && event.target.localName?.startsWith('bili-')) {
      a = event.composedPath().find((el) => el instanceof HTMLAnchorElement);
    }
    cleanAnchor(a);
  }
  // Delegation also handles asynchronously inserted cards and the context menu.
  for (const type of [
    'pointerover',
    'pointerdown',
    'focusin',
    'contextmenu',
    'click',
    'auxclick',
    'dragstart'
  ]) {
    window.addEventListener(type, cleanTarget, options);
  }
  function current() {
    // location.search is empty for both "/video/BV…/" and "/video/BV…/?".
    if (controller.signal.aborted) return;
    const before = location.href,
      after = blCleanVideoURL(before);
    if (before !== after) {
      try {
        history.replaceState(history.state, '', after);
      } catch {}
    }
  }
  if (location.hostname === 'www.bilibili.com') {
    current();
    // Coalesce router changes without overriding the site's History methods.
    let queued = false;
    const schedule = () => {
      if (queued || !location.href.includes('?')) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        current();
      });
    };
    window.navigation?.addEventListener('currententrychange', schedule, options);
    window.addEventListener('pageshow', current, options);
    window.addEventListener('popstate', schedule, options);
  }
  return () => controller.abort();
}
