// One read on explicit opt-in. Use the media clock for all seeks, buffering
// and speed changes. Ordinary scrolling and fixed text only, never scripts.
function blFixedDanmaku(video, layer, button, cid, signal) {
  let items,
    request,
    cursor = 0,
    running = false;
  const active = new Map();
  const seconds = 8;
  function clear() {
    for (const animation of active.values()) animation.cancel();
    active.clear();
    layer.replaceChildren();
  }
  function reset() {
    clear();
    let lo = 0,
      hi = items?.length || 0;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (items[mid].time < video.currentTime - 0.15) lo = mid + 1;
      else hi = mid;
    }
    cursor = lo;
  }
  function render() {
    if (!running || !items || layer.hidden || document.hidden || video.seeking || signal.aborted) return;
    const time = video.currentTime;
    if (!(items[cursor]?.time <= time)) return;
    const width = layer.clientWidth;
    const lanes = Math.max(1, Math.min(14, Math.floor((layer.clientHeight - 55) / 29)));
    while (items[cursor]?.time <= time) {
      const item = items[cursor++];
      if (time - item.time > 1 || active.size >= lanes * 2 || !width) continue;
      const el = document.createElement('span');
      el.textContent = item.text;
      const fixed = item.mode !== 1;
      el.style.top = (item.mode === 4 ? lanes - 1 : item.mode === 5 ? 0 : cursor % lanes) * 29 + 'px';
      layer.append(el);
      const frames = fixed
        ? [
            { transform: 'translateX(-50%)', left: '50%' },
            { transform: 'translateX(-50%)', left: '50%' }
          ]
        : [{ transform: `translateX(${width}px)` }, { transform: 'translateX(-100%)' }];
      const animation = el.animate(frames, { duration: fixed ? 4000 : seconds * 1000, easing: 'linear' });
      animation.currentTime = (time - item.time) * 1000;
      animation.playbackRate = video.playbackRate;
      active.set(el, animation);
      animation.onfinish = () => {
        active.delete(el);
        el.remove();
      };
    }
  }
  function stop() {
    running = false;
    for (const a of active.values()) a.pause();
  }
  function play() {
    if (video.paused || video.seeking || video.readyState < 3) return;
    running = true;
    for (const a of active.values()) a.play();
    render();
  }
  function toggle(on) {
    layer.hidden = !on;
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? '关闭弹幕' : '开启弹幕';
    reset();
    if (on) play();
  }
  button.onclick = async () => {
    if (!layer.hidden || items) return toggle(layer.hidden);
    if (request || signal.aborted) return;
    button.disabled = true;
    button.textContent = '正在读取弹幕…';
    const ctrl = (request = new AbortController());
    try {
      const response = await fetch('https://api.bilibili.com/x/v1/dm/list.so?oid=' + cid, {
        credentials: 'include',
        redirect: 'error',
        signal: AbortSignal.any([signal, ctrl.signal, AbortSignal.timeout(10000)])
      });
      if (!response.ok) throw new Error();
      const xml = await response.text();
      if (xml.length > 8000000 || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error();
      const root = new DOMParser().parseFromString(xml, 'text/xml').documentElement;
      if (root.localName !== 'i' || root.querySelector('parsererror')) throw new Error();
      const rows = [];
      for (const d of root.querySelectorAll('d[p]')) {
        const [time, mode] = d.getAttribute('p').split(',', 2).map(Number);
        if (!Number.isFinite(time) || time < 0 || ![1, 4, 5].includes(mode) || !d.textContent.trim())
          continue;
        rows.push({ time, mode, text: d.textContent.slice(0, 150) });
        if (rows.length === 20000) break;
      }
      if (signal.aborted) return;
      if (!rows.length) {
        button.textContent = '暂无普通弹幕';
        return;
      }
      items = rows.sort((a, b) => a.time - b.time);
      toggle(true);
    } catch {
      if (!signal.aborted) button.textContent = '重试弹幕';
    } finally {
      request = null;
      button.disabled = false;
    }
  };
  for (const type of ['pause', 'waiting', 'ended']) video.addEventListener(type, stop, { signal });
  video.addEventListener('playing', play, { signal });
  video.addEventListener('seeking', reset, { signal });
  video.addEventListener('seeked', play, { signal });
  video.addEventListener('timeupdate', render, { signal });
  video.addEventListener(
    'ratechange',
    () => {
      for (const a of active.values()) a.playbackRate = video.playbackRate;
    },
    { signal }
  );
  document.addEventListener('visibilitychange', reset, { signal });
  signal.addEventListener(
    'abort',
    () => {
      clear();
      request?.abort();
      button.onclick = null;
    },
    { once: true }
  );
}
