// Worker-only, read-only community data. No URL, BV number, CID, playback
// position, Google/Bilibili account or installation ID is sent to the service.
const blSegments = (() => {
  const cache = new Map();
  const pending = new Map();
  let retryAfter = 0;
  async function request(prefix) {
    const response = await fetch('https://bsb.prts.cc/api/skipSegments/' + prefix, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(5500)
    });
    if (response.status === 404) return [];
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
      throw new Error();
    if (Number(response.headers.get('content-length')) > 512000) throw new Error();
    const text = await response.text();
    if (text.length > 512000) throw new Error();
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error();
    return data;
  }
  async function lookup(bvid) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bvid));
    const prefix = new DataView(digest).getUint16(0).toString(16).padStart(4, '0');
    const cached = cache.get(prefix);
    let rows = cached?.expires > Date.now() ? cached.rows : null;
    if (!rows) {
      if (Date.now() < retryAfter) return [];
      if (!pending.has(prefix)) {
        pending.set(
          prefix,
          request(prefix)
            .then((result) => {
              cache.delete(prefix);
              if (cache.size >= 24) cache.delete(cache.keys().next().value);
              cache.set(prefix, { rows: result, expires: Date.now() + 600000 });
              return result;
            })
            .catch(() => {
              retryAfter = Date.now() + 60000;
              return [];
            })
            .finally(() => pending.delete(prefix))
        );
      }
      rows = await pending.get(prefix);
    }
    const list = rows.find((row) => row?.videoID === bvid)?.segments;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (s) =>
          s?.category === 'sponsor' &&
          s.actionType === 'skip' &&
          !(s.votes < 0) &&
          /^[1-9]\d{0,18}$/.test(s.cid) &&
          Array.isArray(s.segment) &&
          s.segment.length === 2 &&
          s.segment.every(Number.isFinite) &&
          Number.isFinite(s.videoDuration)
      )
      .slice(0, 128)
      .map((s) => ({
        cid: String(s.cid),
        start: s.segment[0],
        end: s.segment[1],
        duration: s.videoDuration
      }));
  }
  return lookup;
})();
