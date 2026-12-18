// Reads use only a 4-digit hash prefix. Only an explicitly confirmed
// contribution sends a full video ID, part, timestamps and contributor ID.
const blSegments = (() => {
  const endpoint = 'https://bsb.prts.cc/api/skipSegments';
  const anonymous = {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store'
  };
  const cache = new Map();
  const pending = new Map();
  let retryAfter = 0;
  async function request(prefix) {
    const response = await fetch(endpoint + '/' + prefix, {
      ...anonymous,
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
  async function hash(bvid) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bvid));
    return new DataView(digest).getUint16(0).toString(16).padStart(4, '0');
  }
  async function lookup(bvid, cid) {
    const prefix = await hash(bvid);
    const cached = cache.get(prefix);
    let rows = cached?.expires > Date.now() ? cached.rows : null;
    if (!rows) {
      if (Date.now() < retryAfter) return null;
      if (!pending.has(prefix)) {
        const task = request(prefix)
          .then((result) => {
            if (pending.get(prefix) !== task) return result;
            cache.delete(prefix);
            if (cache.size >= 24) cache.delete(cache.keys().next().value);
            cache.set(prefix, { rows: result, expires: Date.now() + 600000 });
            return result;
          })
          .catch(() => {
            if (pending.get(prefix) === task) retryAfter = Date.now() + 60000;
            return null;
          })
          .finally(() => {
            if (pending.get(prefix) === task) pending.delete(prefix);
          });
        pending.set(prefix, task);
      }
      rows = await pending.get(prefix);
    }
    if (!rows) return null;
    const list = rows.find((row) => row?.videoID === bvid)?.segments;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (s) =>
          blSegmentConfig.supports(s?.category, s?.actionType) &&
          (s.votes === undefined || (Number.isFinite(s.votes) && s.votes >= 0)) &&
          (typeof s.cid === 'string' || Number.isSafeInteger(s.cid)) &&
          String(s.cid) === cid &&
          Array.isArray(s.segment) &&
          s.segment.length === 2 &&
          s.segment.every(Number.isFinite) &&
          Number.isFinite(s.videoDuration)
      )
      .slice(0, 128)
      .map((s) => ({
        cid: String(s.cid),
        category: s.category,
        action: s.actionType,
        start: s.segment[0],
        end: s.segment[1],
        duration: s.videoDuration
      }));
  }
  let contributor;
  async function contributorId() {
    const { segmentUserId } = await chrome.storage.local.get('segmentUserId');
    if (typeof segmentUserId === 'string' && /^[a-f0-9]{64}$/.test(segmentUserId)) return segmentUserId;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
      n.toString(16).padStart(2, '0')
    ).join('');
    await chrome.storage.local.set({ segmentUserId: id });
    return id;
  }
  const writing = new Set();
  lookup.submit = async (draft) => {
    const { bvid, cid, duration, category, start, end } = draft;
    if (typeof cid !== 'string' || !/^[1-9]\d{0,18}$/.test(cid) || blSegmentConfig.draftError(draft))
      return 'invalid';
    const key = bvid + ':' + cid;
    if (writing.has(key)) return 'busy';
    writing.add(key);
    try {
      const userID = await (contributor ??= contributorId().finally(() => (contributor = null)));
      const response = await fetch(endpoint, {
        ...anonymous,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoID: bvid,
          cid,
          userID,
          userAgent: 'BiliLean/' + chrome.runtime.getManifest().version,
          videoDuration: duration,
          segments: [{ category, actionType: 'skip', segment: [start, end] }]
        }),
        signal: AbortSignal.timeout(12000)
      });
      if (response.status !== 200)
        return (
          { 400: 'invalid', 403: 'rejected', 409: 'duplicate', 429: 'busy' }[response.status] || 'unknown'
        );
      if (
        !response.headers.get('content-type')?.includes('application/json') ||
        Number(response.headers.get('content-length')) > 8192
      )
        return 'unknown';
      const text = await response.text();
      if (text.length > 8192) return 'unknown';
      const result = JSON.parse(text);
      if (
        !Array.isArray(result) ||
        !result.some(
          (r) =>
            typeof r?.UUID === 'string' &&
            r.UUID.length > 0 &&
            r.category === category &&
            Array.isArray(r.segment) &&
            r.segment[0] === start &&
            r.segment[1] === end
        )
      )
        return 'unknown';
      const prefix = await hash(bvid);
      cache.delete(prefix);
      pending.delete(prefix);
      return 'saved';
    } finally {
      writing.delete(key);
    }
  };
  return lookup;
})();
