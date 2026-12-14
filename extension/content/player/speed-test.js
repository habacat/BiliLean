function blSpeedTest(lifetime) {
  const sampleSize = 512 * 1024;
  async function probe(url, stop) {
    const start = performance.now();
    const signal = AbortSignal.any([stop, AbortSignal.timeout(5500)]);
    try {
      const response = await fetch(url, {
        headers: { Range: 'bytes=0-' + (sampleSize - 1) },
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal
      });
      if (response.status !== 206 || !response.body) {
        await response.body?.cancel();
        return { error: response.ok ? '不支持分段' : 'HTTP ' + response.status };
      }
      let bytes = 0,
        first;
      const reader = response.body.getReader();
      try {
        while (bytes < sampleSize) {
          const { done, value } = await reader.read();
          if (done) break;
          first ??= performance.now();
          bytes += value.byteLength;
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      if (!bytes) return { error: '无数据' };
      const ms = Math.max(1, performance.now() - start);
      return { rate: bytes / 1000 / ms, ms: Math.round(first - start), bytes };
    } catch {
      return { error: signal.aborted ? '超时' : '不可用' };
    }
  }
  function connect(port) {
    if (port.name !== 'bl-speed' || port.sender?.id !== chrome.runtime.id) return;
    let run;
    const stop = () => run?.abort();
    const send = (data) => {
      try {
        port.postMessage(data);
      } catch {
        stop();
      }
    };
    port.onDisconnect.addListener(() => {
      stop();
      lifetime.removeEventListener('abort', dispose);
    });
    const dispose = () => {
      stop();
      port.disconnect();
    };
    lifetime.addEventListener('abort', dispose, { once: true });
    port.onMessage.addListener(async (msg) => {
      stop();
      if (msg !== 'start' || lifetime.aborted) return;
      const { signal } = (run = new AbortController());
      const { video, samples } = blMedia.tracks('speed');
      if (!video.length) return send({ error: '当前没有可测速的视频轨，请先播放普通视频。' });
      const jobs = new Map();
      for (const [id, url] of samples) {
        if (!blMedia.valid(url)) {
          send({ id, error: '无匹配源' });
          continue;
        }
        if (!jobs.has(url)) jobs.set(url, []);
        jobs.get(url).push(id);
      }
      // Compare like for like. Concurrent transfers would share the same link.
      for (const [url, ids] of jobs) {
        if (signal.aborted) return;
        const result = await probe(url, signal);
        if (signal.aborted) return;
        for (const id of ids) send({ id, ...result });
      }
      send({ done: true });
    });
  }
  chrome.runtime.onConnect.addListener(connect);
  lifetime.addEventListener('abort', () => chrome.runtime.onConnect.removeListener(connect), { once: true });
}
