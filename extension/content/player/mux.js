// Combine clear, single-track fragmented MP4s without transcoding. Keep the
// media payloads as Blob slices: only movie/fragment headers enter JS memory.
const blMux = (() => {
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const get = (b, i) => view(b).getUint32(i);
  const set = (b, i, n) => view(b).setUint32(i, n);
  function check(ok) {
    if (!ok) throw new Error('此封装不支持合并，请分别下载原轨');
  }
  const type = (b) => String.fromCharCode(...b.subarray(4, 8));
  function boxes(b) {
    const result = [];
    for (let i = 8; i < b.length;) {
      const n = get(b, i);
      check(n >= 8 && n <= b.length - i);
      result.push(b.subarray(i, i + n));
      i += n;
    }
    return result;
  }
  function find(b, key) {
    const item = boxes(b).find((x) => type(x) === key);
    check(item);
    return item;
  }
  function container(name, items) {
    const n = 8 + items.reduce((s, b) => s + b.length, 0);
    const out = new Uint8Array(n);
    set(out, 0, n);
    out.set(
      Array.from(name, (c) => c.charCodeAt(0)),
      4
    );
    let offset = 8;
    for (const b of items) {
      out.set(b, offset);
      offset += b.length;
    }
    return out;
  }
  const bytes = async (blob, start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer());
  async function parse(blob, id) {
    let ftyp, trak, trex, mvhd, scale, fragment;
    const segments = [];
    for (let i = 0; i < blob.size;) {
      const header = await bytes(blob, i, i + 8);
      check(header.length === 8);
      const size = get(header, 0),
        key = type(header);
      check(size >= 8 && size <= blob.size - i);
      const end = i + size;
      if (key === 'ftyp') ftyp = blob.slice(i, end);
      if (key === 'moov' || key === 'moof') {
        check(size < 8 * 1024 * 1024);
        const b = await bytes(blob, i, end);
        if (key === 'moov') {
          check(boxes(b).filter((x) => type(x) === 'trak').length === 1);
          trak = find(b, 'trak');
          mvhd = find(b, 'mvhd');
          trex = find(find(b, 'mvex'), 'trex');
          const tk = find(trak, 'tkhd'),
            mdia = find(trak, 'mdia'),
            md = find(mdia, 'mdhd');
          check(get(find(mdia, 'hdlr'), 16) === (id === 1 ? 0x76696465 : 0x736f756e));
          scale = get(md, md[8] ? 28 : 20);
          check(scale > 0);
          set(tk, tk[8] ? 28 : 20, id);
          set(trex, 12, id);
        } else {
          const traf = find(b, 'traf'),
            tfhd = find(traf, 'tfhd'),
            tfdt = find(traf, 'tfdt');
          check(scale && !(get(tfhd, 8) & 1) && !fragment);
          set(tfhd, 12, id);
          const time = (tfdt[8] ? Number(view(tfdt).getBigUint64(12)) : get(tfdt, 12)) / scale;
          fragment = { time, b, end };
        }
      } else if (key === 'mdat') {
        check(fragment && fragment.end === i);
        segments.push({ ...fragment, payload: blob.slice(i, end) });
        fragment = null;
      }
      i = end;
    }
    check(ftyp && trak && trex && segments.length && !fragment);
    return { ftyp, trak, trex, mvhd, segments };
  }
  return async (video, audio) => {
    const [v, a] = await Promise.all([parse(video, 1), parse(audio, 2)]);
    const timescale = (h) => get(h, h[8] ? 28 : 20);
    const ratio = timescale(v.mvhd) / timescale(a.mvhd);
    check(Number.isFinite(ratio) && ratio > 0);
    if (ratio !== 1) {
      const tk = find(a.trak, 'tkhd');
      check(!tk[8] && !boxes(a.trak).some((x) => type(x) === 'edts'));
      set(tk, 28, Math.round(get(tk, 28) * ratio));
    }
    set(v.mvhd, v.mvhd.length - 4, 3);
    const moov = container('moov', [v.mvhd, v.trak, a.trak, container('mvex', [v.trex, a.trex])]);
    const out = [v.ftyp, moov];
    let seq = 0;
    for (const { b, payload } of [...v.segments, ...a.segments].sort((x, y) => x.time - y.time)) {
      set(find(b, 'mfhd'), 12, ++seq);
      out.push(b, payload);
    }
    return new Blob(out, { type: 'video/mp4' });
  };
})();
