// Only play an HLS variant explicitly returned for this room and viewer.
// The browser handles playlists, demuxing, codecs and media buffering.
(() => {
  'use strict';
  const { node, link, safeURL } = blCards;
  const { id, text, area, action, address, message } = blLive;
  const requested = location.pathname.split('/')[1];
  function streams(play) {
    const variants = [];
    const seen = new Set();
    for (const stream of Array.isArray(play?.stream) ? play.stream : []) {
      if (stream?.protocol_name !== 'http_hls' || !Array.isArray(stream.format)) continue;
      for (const format of stream.format) {
        if (!['ts', 'fmp4'].includes(format?.format_name) || !Array.isArray(format.codec)) continue;
        for (const codec of format.codec) {
          if (
            codec?.codec_name !== 'avc' ||
            !Array.isArray(codec.url_info) ||
            !id(codec.current_qn) ||
            !/^\/(?!\/)/.test(codec.base_url) ||
            codec.is_drm ||
            codec.drm_info?.is_drm
          )
            continue;
          for (const line of codec.url_info.slice(0, 6)) {
            if (!/^https:\/\/[\w.-]+$/.test(line?.host) || typeof line.extra !== 'string') continue;
            const url = safeURL(
              line.host + codec.base_url + line.extra,
              /^(?:[\w-]+\.)+bilivideo\.(com|cn|net)$/,
              /^\/(?:[\w.-]+\/)*[\w.-]+\.m3u8$/i
            );
            if (!url || seen.has(url)) continue;
            seen.add(url);
            variants.push({
              url,
              qn: Number(codec.current_qn),
              allowed: codec.accept_qn,
              format: format.format_name
            });
          }
        }
      }
    }
    // A CDN may return several hosts for one format. Keep a slot for the
    // other container in case decoding the preferred one fails.
    const fmp4 = variants.filter((v) => v.format === 'fmp4');
    const ts = variants.filter((v) => v.format === 'ts');
    return [...fmp4.slice(0, ts.length ? 5 : 6), ...ts].slice(0, 6);
  }
  blStatic('liveRoom', (_, prefs) => {
    const { shell, head, status } = blLive.layout(true);
    const info = node('div', 'live-info');
    const title = node('h1', '', '直播间 ' + requested);
    const details = node('div', 'live-meta');
    const interactive = link(address('chat'), '互动模式');
    interactive.title = '打开原站播放器、聊天与关注';
    const stage = node('div', 'live-stage');
    const video = node('video');
    video.playsInline = true;
    video.controls = true;
    video.preload = 'none';
    const slate = node('div', 'live-slate');
    const bar = node('div', 'live-controls');
    const quality = node('select', 'duration-filter');
    quality.setAttribute('aria-label', '直播清晰度');
    const refresh = action('重新连接', 'category');
    const mini = action('画中画', 'category');
    const full = action('全屏', 'category');
    const pip = document.pictureInPictureEnabled && !!video.requestPictureInPicture;
    const state = node('span', 'live-state', '正在连接');
    const meta = node('div', 'live-heading');
    meta.append(state, title);
    info.append(meta, details);
    const top = node('div', 'live-top');
    top.append(info, interactive);
    stage.append(video, slate);
    bar.append(quality, refresh, mini, full, status);
    shell.classList.add('bl-live-room');
    shell.append(head, top, stage, bar);
    blNavigation.mount(shell);
    document.title = title.textContent;
    let request,
      source,
      room,
      qn = 400,
      attempting = false,
      pausedByTab = false,
      stopped = false;
    let wanted = prefs.autoplay;
    function setState(value) {
      state.textContent = value;
      state.toggleAttribute('data-on', value === '直播中');
    }
    function closeSource() {
      source?.abort();
      video.removeAttribute('src');
      video.load();
    }
    function notice(reason, allowRetry) {
      closeSource();
      slate.hidden = false;
      slate.replaceChildren(node('strong', '', reason));
      const buttons = node('div', 'live-actions');
      if (allowRetry) {
        const retry = action('重试');
        retry.onclick = () => tune(qn, true);
        buttons.append(retry);
      }
      buttons.append(link(address('original'), '原版直播间'));
      slate.append(buttons);
      quality.hidden = mini.hidden = full.hidden = true;
      refresh.hidden = allowRetry;
      status.textContent = '';
      setState(allowRetry ? '连接中断' : '暂不可播');
    }
    async function start() {
      if (stopped || document.hidden || !wanted || !video.hasAttribute('src')) return;
      const current = source;
      try {
        await video.play();
      } catch (error) {
        if (current?.signal.aborted || error.name !== 'NotAllowedError' || !wanted || document.hidden) return;
        video.muted = true;
        try {
          await video.play();
        } catch {
          /* Native controls remain available. */
        }
      }
    }
    function attach(choices, labels) {
      closeSource();
      slate.hidden = true;
      mini.hidden = !pip;
      full.hidden = refresh.hidden = false;
      const ctrl = (source = new AbortController());
      const { signal } = ctrl;
      let timer;
      const clear = () => clearTimeout(timer);
      signal.addEventListener('abort', clear, { once: true });
      function check() {
        clear();
        if (document.hidden || !wanted || signal.aborted) return;
        const at = video.currentTime;
        timer = setTimeout(() => {
          if (!signal.aborted && wanted && !document.hidden && video.currentTime <= at + 0.05) next();
        }, 13500);
      }
      function next() {
        clear();
        if (signal.aborted) return;
        const choice = choices.shift();
        if (!choice) return notice('直播线路暂不可用', true);
        qn = choice.qn;
        const options = new Set([
          ...(Array.isArray(choice.allowed) ? choice.allowed : []).filter(id).map(Number),
          qn
        ]);
        quality.replaceChildren(...[...options].map((n) => new Option(labels.get(n) || '清晰度 ' + n, n)));
        quality.value = String(qn);
        quality.hidden = options.size <= 1;
        attempting = true;
        video.src = choice.url;
        setState(wanted ? '正在连接' : '已暂停');
        status.textContent = '';
        if (wanted) {
          check();
          start();
        }
      }
      function on(type, fn) {
        video.addEventListener(type, fn, { signal });
      }
      on('play', () => {
        wanted = true;
        check();
      });
      on('playing', () => {
        attempting = false;
        wanted = true;
        clear();
        setState('直播中');
      });
      on('pause', () => {
        if (video.error || video.ended || !video.paused) return;
        clear();
        if (!pausedByTab) wanted = attempting = false;
        setState('已暂停');
      });
      on('waiting', check);
      on('stalled', () => {
        if (video.readyState < 3) check();
      });
      on('error', next);
      on('ended', () => notice('直播已结束或线路中断', true));
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden) {
            clear();
            if (prefs.pauseWhenHidden && !video.paused && document.pictureInPictureElement !== video) {
              pausedByTab = true;
              video.pause();
            }
          } else if (wanted && (pausedByTab || attempting)) {
            pausedByTab = false;
            check();
            start();
          } else if (wanted && video.readyState < 3) check();
        },
        { signal }
      );
      next();
    }
    async function about(expected, signal) {
      try {
        const data = await blApi.live('room/v1/Room/get_info', { room_id: expected }, signal);
        if (signal.aborted || String(data.room_id) !== expected) return;
        title.textContent = text(data.title) || '直播间 ' + expected;
        document.title = title.textContent + ' - 直播';
        const poster = blLive.cover(data.user_cover) || blLive.cover(data.keyframe);
        if (poster) video.poster = poster;
        const author = node('span');
        details.replaceChildren(author);
        if (id(data.parent_area_id) && text(data.area_name))
          details.append(link(area(data.parent_area_id, data.area_id), data.area_name));
        details.append(node('span', '', '房间 ' + expected));
        if (!id(data.uid)) return;
        const { info } = await blApi.live('live_user/v1/Master/info', { uid: data.uid }, signal);
        if (signal.aborted || String(info?.uid) !== String(data.uid) || !text(info.uname)) return;
        author.replaceWith(link('https://space.bilibili.com/' + data.uid, info.uname, true));
      } catch {
        /* Metadata and author lookups are optional. */
      }
    }
    async function tune(value, reload = false) {
      if (stopped) return;
      request?.abort();
      const { signal } = (request = new AbortController());
      quality.disabled = refresh.disabled = true;
      status.textContent = '正在读取直播线路…';
      try {
        const data = await blApi.live(
          'xlive/web-room/v2/index/getRoomPlayInfo',
          {
            room_id: requested,
            protocol: 1,
            format: '1,2',
            codec: 0,
            qn: value,
            platform: 'web',
            ptype: 8
          },
          signal
        );
        if (signal.aborted) return;
        const canonical = String(data.room_id);
        if (
          !id(canonical) ||
          (requested !== canonical && requested !== String(data.short_id)) ||
          (room && room !== canonical)
        )
          return notice('无法确认直播间', true);
        if (
          data.is_hidden ||
          data.is_locked ||
          data.encrypted ||
          data.is_drm ||
          data.is_paid ||
          data.is_preview
        )
          return notice('请在原版直播间查看', false);
        room = canonical;
        if (!details.childElementCount || reload) about(room, signal);
        const liveStatus = Number(data.live_status);
        if (liveStatus !== 1) {
          if (liveStatus !== 0 && liveStatus !== 2) return notice('无法确认开播状态', true);
          const reason = liveStatus === 2 ? '正在轮播，请在原版查看' : '主播暂未开播';
          notice(reason, false);
          setState(liveStatus === 2 ? '轮播中' : '未开播');
          return;
        }
        const play = data.playurl_info?.playurl;
        const choices = streams(play);
        if (!choices.length) return notice('此直播需要原站播放器', false);
        const labels = new Map();
        for (const entry of Array.isArray(play.g_qn_desc) ? play.g_qn_desc : []) {
          if (id(entry?.qn) && text(entry.desc)) labels.set(Number(entry.qn), entry.desc);
        }
        attach(choices, labels);
      } catch (error) {
        if (signal.aborted) return;
        if (!video.hasAttribute('src') || ['login', 'verify'].includes(error.message))
          notice(blApi.explain(error), true);
        else message(status, error, () => tune(value));
      } finally {
        if (!signal.aborted) {
          quality.value = String(qn);
          quality.disabled = refresh.disabled = false;
        }
      }
    }
    function fullscreen() {
      const job = document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen();
      job.catch(() => {
        status.textContent = '无法进入全屏，请使用播放器控件。';
      });
    }
    full.onclick = fullscreen;
    mini.hidden = full.hidden = true;
    mini.onclick = async () => {
      try {
        if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
      } catch {
        status.textContent = '请先开始播放，再打开画中画。';
      }
    };
    video.addEventListener('enterpictureinpicture', () => {
      mini.textContent = '退出画中画';
    });
    video.addEventListener('leavepictureinpicture', () => {
      mini.textContent = '画中画';
    });
    refresh.onclick = () => tune(qn, true);
    quality.onchange = () => tune(Number(quality.value));
    quality.hidden = true;
    if (prefs.keys)
      document.addEventListener(
        'keydown',
        (e) => {
          if (
            stopped ||
            !e.isTrusted ||
            e.defaultPrevented ||
            e.isComposing ||
            e.repeat ||
            e.altKey ||
            e.ctrlKey ||
            e.metaKey ||
            e.shiftKey ||
            e.target.closest?.('input,textarea,select,button,a,[contenteditable]') ||
            !video.hasAttribute('src')
          )
            return;
          if (e.code === 'KeyF') fullscreen();
          else if (e.code === 'Space') {
            if (video.paused) {
              wanted = true;
              start();
            } else {
              wanted = false;
              video.pause();
            }
          } else return;
          e.preventDefault();
        },
        true
      );
    function stop() {
      stopped = true;
      request?.abort();
      closeSource();
    }
    chrome.storage.onChanged.addListener((changes, scope) => {
      if (scope === 'local' && (changes.enabled?.newValue === false || changes.live?.newValue === false)) {
        stop();
        notice('精简直播已关闭', false);
        bar.hidden = true;
      }
    });
    window.addEventListener('pagehide', (e) => {
      if (!e.persisted) stop();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && !stopped && wanted) tune(qn, true);
    });
    if (video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL')) {
      tune(qn);
    } else if (!prefs.fixed && blPage.params.get('bl_player') !== '1') {
      // A browser without native HLS can still use the site's interactive player.
      location.replace(address('chat'));
    } else {
      notice('浏览器不支持 HLS，请切换到互动模式', false);
      refresh.hidden = true;
    }
  });
})();
