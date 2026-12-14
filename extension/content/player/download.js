function blDownloads({ on, signal: lifetime, prefs }) {
  let downloading,
    widget,
    allowDownload = prefs.downloadTools;
  async function load(urls, signal, progress) {
    const choices = new Set(urls);
    for (const url of choices) {
      if (!url) continue;
      signal.throwIfAborted();
      const stalled = new AbortController();
      let timer;
      const reset = () => {
        clearTimeout(timer);
        timer = setTimeout(() => stalled.abort(), 20000);
      };
      reset();
      try {
        const r = await fetch(url, {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.any([signal, stalled.signal])
        });
        if (
          r.status !== 200 ||
          !r.body ||
          !/^(audio\/|video\/|application\/octet-stream)/i.test(r.headers.get('content-type') || '')
        ) {
          await r.body?.cancel();
          continue;
        }
        const total = Number(r.headers.get('content-length'));
        let count = 0;
        // Let Chromium back the completed Blob with its own storage instead of
        // retaining the entire video as an array of JavaScript byte buffers.
        const stream = r.body.pipeThrough(
          new TransformStream({
            transform(chunk, output) {
              count += chunk.byteLength;
              reset();
              progress(count, total);
              output.enqueue(chunk);
            }
          })
        );
        const blob = await new Response(stream).blob();
        if (blob.size && (!total || blob.size === total)) return blob;
      } catch {
        signal.throwIfAborted();
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error('当前轨道下载失败，请重试或换源');
  }
  async function download(kind, label) {
    if (downloading) {
      downloading.abort();
      return;
    }
    const quality = kind === 'audio' ? 0 : Number(widget.querySelector('select').value);
    const media = blMedia.tracks(quality);
    const parts = kind === 'both' ? ['video', 'audio'] : [kind];
    if (parts.some((k) => !media[k].length)) {
      label.textContent = '暂未取得所需轨道，请先播放';
      return;
    }
    const title = (document.querySelector('h1.video-title')?.textContent || document.title).trim();
    const part = new URLSearchParams(location.search).get('p');
    const suffix = media.qualities.find(([id]) => id === quality)?.[1] || '';
    const name =
      (title + (suffix ? ' - ' + suffix : '')).replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').slice(0, 130) +
      (/^\d{1,6}$/.test(part) ? ' - P' + part : '');
    const { signal } = (downloading = new AbortController());
    widget.dataset.busy = '';
    let last = 0;
    try {
      const files = [];
      for (const key of parts) {
        const text = key === 'video' ? '视频' : '音频';
        label.textContent = text + '准备中 · 点击取消';
        files.push(
          await load(media[key], signal, (n, total) => {
            if (performance.now() - last < 160) return;
            last = performance.now();
            label.textContent =
              text +
              ' ' +
              (total ? Math.floor((n / total) * 100) + '%' : (n / 1048576).toFixed(1) + ' MB') +
              ' · 点击取消';
          })
        );
      }
      label.textContent = '正在封装…';
      const blob = kind === 'both' ? await blMux(...files) : new Blob(files, { type: kind + '/mp4' });
      signal.throwIfAborted();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name + (kind === 'audio' ? '.m4a' : kind === 'video' ? ' - 无声.mp4' : '.mp4');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      label.textContent = '已交给浏览器保存';
    } catch (e) {
      label.textContent = signal.aborted ? '已取消' : e.message;
    } finally {
      downloading = null;
      if (widget) delete widget.dataset.busy;
    }
  }
  function mount() {
    if (!allowDownload || lifetime.aborted) return;
    const area = document.querySelector('.bpx-player-video-area');
    if (!area) return;
    if (!widget) {
      widget = document.createElement('div');
      widget.id = 'bl-download';
      const opener = document.createElement('button');
      opener.type = 'button';
      opener.title = '下载当前视频或音频';
      opener.setAttribute('aria-label', opener.title);
      opener.textContent = '↓';
      const menu = document.createElement('div'),
        status = document.createElement('span');
      status.setAttribute('role', 'status');
      const resolution = document.createElement('select');
      resolution.setAttribute('aria-label', '下载清晰度');
      menu.append(resolution);
      let previous;
      function updateQuality() {
        const { qualities, current } = blMedia.tracks('menu');
        const key = location.pathname + location.search;
        const chosen = key === previous ? resolution.value : '0';
        previous = key;
        const label = qualities.find(([id]) => id === current)?.[1];
        resolution.replaceChildren(
          new Option('跟随播放' + (label ? ' · ' + label : ''), '0'),
          ...qualities.map(([id, name]) => new Option(name.slice(0, 48), String(id)))
        );
        if (qualities.some(([id]) => String(id) === chosen)) resolution.value = chosen;
        if (!downloading) status.textContent = '';
      }
      widget.onpointerenter = updateQuality;
      opener.onfocus = updateQuality;
      resolution.onpointerdown = () => {
        widget.dataset.open = '';
      };
      opener.onclick = () => {
        if (downloading) downloading.abort();
        else widget.toggleAttribute('data-open');
      };
      for (const [kind, name] of [
        ['both', '下载视频（含声音）'],
        ['audio', '仅音频 · M4A'],
        ['video', '仅视频轨 · 无声']
      ]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.onclick = (e) => {
          if (e.isTrusted) download(kind, status);
        };
        menu.append(b);
      }
      status.onclick = () => downloading?.abort();
      menu.append(status);
      widget.append(opener, menu);
      widget.onpointerleave = () => {
        if (document.activeElement !== resolution) widget.removeAttribute('data-open');
      };
      resolution.onblur = () => {
        if (!widget.matches(':hover')) widget.removeAttribute('data-open');
      };
      widget.onkeydown = (e) => {
        if (e.key === 'Escape') {
          widget.removeAttribute('data-open');
          opener.blur();
        }
      };
      for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick'])
        widget.addEventListener(type, (e) => e.stopPropagation());
    }
    if (widget.parentElement !== area) area.append(widget);
  }
  function setEnabled(value) {
    allowDownload = value;
    if (value) mount();
    else {
      downloading?.abort();
      widget?.remove();
    }
  }
  lifetime.addEventListener('abort', () => setEnabled(false), { once: true });
  on(document, 'loadedmetadata', mount, true);
  blPage.ready.then(mount);
  return setEnabled;
}
