// Public host names cross-checked against PiliPlus CDNService (d1fdfa1).
// Only accept Bilibili DASH files. Never accept an arbitrary replacement host.
const blSources = (() => {
  const groups = [
    ['阿里云', ['ali', 'alib', 'alio1']],
    ['腾讯云', ['cos', 'cosb', 'coso1']],
    ['华为云', ['hw', 'hwb', 'hwo1', '08c', '08h', '08ct']],
    ['海外', ['aliov', 'cosov', 'hwov']]
  ];
  const rows = [
    ['auto', '跟随播放器'],
    ['base', '原始主线'],
    ['backup', '原站备用']
  ];
  for (const [name, codes] of groups)
    for (const code of codes)
      rows.push([code, name + ' · ' + code, 'upos-sz-mirror' + code + '.bilivideo.com']);
  rows.push(
    ['tf_hw', '华为云 · TF', 'upos-tf-all-hw.bilivideo.com'],
    ['tf_tx', '腾讯云 · TF', 'upos-tf-all-tx.bilivideo.com'],
    ['hk', '香港 · BCache', 'cn-hk-eq-bcache-01.bilivideo.com'],
    ['akamai', '海外 · Akamai', 'upos-hz-mirrorakam.akamaized.net']
  );
  const names = new Map(rows.map(([id, , host]) => [id, host]));
  function parse(value) {
    if (typeof value !== 'string' || !value.includes('.m4s')) return;
    try {
      const u = new URL(value);
      if (
        u.protocol !== 'https:' ||
        u.username ||
        u.password ||
        !/^\/(?:v\d+\/resource\/)?upgcxcode\/[\w./-]+\.m4s$/.test(u.pathname)
      )
        return;
      if (
        /^(?:[\w-]+\.)+(?:bilivideo\.(?:com|cn|net)|edge\.mountaintoys\.cn)$/.test(u.hostname) ||
        u.hostname === names.get('akamai')
      )
        return u;
    } catch {}
  }
  const file = (u) => u.pathname.slice(u.pathname.indexOf('/upgcxcode/'));
  function pick(urls, id) {
    const list = urls.map(parse).filter(Boolean);
    if (!list.length || !names.has(id) || id === 'auto') return;
    if (id === 'base') return list[0].href;
    const mirror = (u) =>
      /^upos-[\w-]+\.bilivideo\.com$/.test(u.hostname) && u.pathname.startsWith('/upgcxcode/') && !u.port;
    if (id === 'backup') return (list.slice(1).find(mirror) || list[1])?.href;
    const host = names.get(id);
    const exact = list.find((u) => u.hostname === host);
    if (exact) return exact.href;
    // Akamai has a different signature. Use only its own player-supplied URL.
    if (id === 'akamai') return;
    const src =
      list.find(mirror) ||
      list.find(
        (u) => u.hostname.endsWith('.bilivideo.com') && !u.port && u.pathname.startsWith('/upgcxcode/')
      );
    if (!src) return;
    src.hostname = host;
    return src.href;
  }
  return Object.freeze({ rows, parse, file, pick, host: (id) => names.get(id) });
})();
