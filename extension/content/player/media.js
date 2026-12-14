const blMedia = (() => {
  'use strict';
  // Revalidate page data here. Shared scripts can be deduplicated across
  // execution worlds. Unlike navigation links, MCDN tracks use explicit ports.
  function valid(value) {
    if (typeof value !== 'string') return false;
    try {
      const u = new URL(value);
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        (/^(?:[\w-]+\.)+(?:bilivideo\.(?:com|cn|net)|edge\.mountaintoys\.cn)$/.test(u.hostname) ||
          u.hostname === 'upos-hz-mirrorakam.akamaized.net') &&
        /^\/(?:v\d+\/resource\/)?upgcxcode\/[\w./-]+\.m4s$/.test(u.pathname)
      );
    } catch {
      return false;
    }
  }
  function tracks(action) {
    let data;
    const receive = (e) => {
      try {
        data = JSON.parse(e.detail);
      } catch {}
    };
    document.addEventListener('bl-tracks', receive, { once: true });
    document.dispatchEvent(new CustomEvent('bl-track-request', { detail: action }));
    document.removeEventListener('bl-tracks', receive);
    const result = {
      current: data?.current,
      qualities: Array.isArray(data?.qualities)
        ? data.qualities
            .slice(0, 32)
            .filter((row) => Array.isArray(row) && Number.isInteger(row[0]) && typeof row[1] === 'string')
        : []
    };
    for (const key of ['video', 'audio']) {
      const urls = data?.[key];
      result[key] = Array.isArray(urls) ? urls.slice(0, 10).filter(valid) : [];
    }
    result.samples = Array.isArray(data?.samples)
      ? data.samples.slice(0, 21).filter((x) => Array.isArray(x) && /^[a-z0-9_]{1,12}$/.test(x[0]))
      : [];
    return result;
  }
  return { tracks, valid };
})();
