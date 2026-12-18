(() => {
  'use strict';
  if (location.hostname !== 'www.bilibili.com' || !/^\/(video|list|bangumi\/play)\//.test(location.pathname))
    return;
  const selector = '#bilibili-player video, .bpx-player-video-wrap video, .bpx-player-container video';
  const route = () => {
    const params = new URLSearchParams(location.search);
    return location.pathname + '?p=' + (params.get('p') || '1') + '&cid=' + (params.get('cid') || '');
  };
  const lifetime = new AbortController();
  const on = (target, event, handler, options = {}) =>
    target.addEventListener(event, handler, {
      ...(options === true ? { capture: true } : options),
      signal: lifetime.signal
    });
  const inRange = (n) => Number.isFinite(n) && n >= 0.5 && n <= 4;
  let memory, toast, timer;
  const seen = new WeakMap();
  function setMemory(value) {
    memory = {
      current: inRange(value?.current) ? value.current : null,
      last: inRange(value?.last) && value.last !== 1 ? value.last : 1.5
    };
  }
  function save(rate, previous) {
    const last = rate !== 1 ? rate : inRange(previous) && previous !== 1 ? previous : memory.last;
    setMemory({ current: rate, last });
    blStore({ speed: memory }).catch(() => {});
  }
  function mainVideo() {
    const all = document.querySelectorAll(selector);
    // The usual one-player case needs no synchronous layout query.
    if (all.length === 1) return all[0];
    if (!all.length) {
      const candidates = document.querySelectorAll('main video, [role="main"] video, #player video');
      return candidates.length === 1 && !candidates[0].loop && candidates[0].videoWidth >= 320
        ? candidates[0]
        : null;
    }
    const players = Array.from(all);
    return (
      players.find((v) => !v.paused && v.getClientRects().length) ||
      players.find((v) => v.getClientRects().length) ||
      all[0]
    );
  }
  function display(video, rate) {
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'bl-rate';
      toast.setAttribute('role', 'status');
    }
    const parent =
      video.closest('.bpx-player-video-area, .bpx-player-container, #bilibili-player') || video.parentElement;
    if (toast.parentElement !== parent) parent.append(toast);
    toast.textContent = (Number.isInteger(rate * 10) ? rate.toFixed(1) : rate) + '×';
    clearTimeout(timer);
    timer = setTimeout(() => toast.remove(), 850);
  }
  function restore(e) {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !v.matches(selector)) return;
    const key = route() + '|' + v.currentSrc;
    if (e.type !== 'loadedmetadata' && seen.get(v) === key) return;
    seen.set(v, key);
    if (memory.current !== null && v.playbackRate !== memory.current) v.playbackRate = memory.current;
  }
  function editing(e) {
    return (
      document.designMode === 'on' ||
      e
        .composedPath()
        .some(
          (el) =>
            el instanceof HTMLElement &&
            (el.isContentEditable ||
              el.matches(
                'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"], bili-comment-box, bili-comment-rich-textarea'
              ))
        )
    );
  }
  function toggleFullscreen(v) {
    const player = v.closest('.bpx-player-container, #bilibili-player') || v.parentElement;
    const button = player.querySelector('.bpx-player-ctrl-full');
    if (button) button.click();
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else player.requestFullscreen().catch(() => {});
  }
  function keydown(e) {
    if (
      !e.isTrusted ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.defaultPrevented
    )
      return;
    const key = e.key.toLowerCase();
    if (!['v', 'x', 'z', 'f'].includes(key) || editing(e)) return;
    const v = mainVideo();
    if (!v) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat && (key === 'z' || key === 'f')) return;
    if (key === 'f') return toggleFullscreen(v);
    const before = v.playbackRate;
    const rate =
      key === 'z'
        ? before === 1
          ? memory.last
          : 1
        : Math.min(4, Math.max(0.5, Math.round((before + (key === 'v' ? 0.1 : -0.1)) * 100) / 100));
    v.playbackRate = rate;
    save(rate, before);
    display(v, rate);
  }
  // Only handle the start of a new video. Never restart a manual pause,
  // a login dialog, a buffer refill, or an ordinary tab switch.
  function configureStart(autoplay) {
    let key = route(),
      handled = false;
    const intent = () => {
      fresh();
      handled = true;
    };
    lifetime.signal.addEventListener('abort', intent, { once: true });
    on(window, 'pagehide', intent);
    function fresh() {
      const next = route();
      if (next !== key) {
        key = next;
        handled = false;
      }
    }
    async function start(v) {
      fresh();
      if (handled || !v.matches(selector) || v.ended || !v.isConnected) return;
      if (!autoplay) {
        if (!v.paused) v.pause();
        return;
      }
      if (!v.paused) {
        intent();
        return;
      }
      // Queue playback before the first decoded frame. The media element itself
      // waits for enough data, without painting an extra paused frame at canplay.
      if (
        v.readyState < HTMLMediaElement.HAVE_METADATA ||
        document.hidden ||
        v !== mainVideo() ||
        document.querySelector('.bili-mini-mask,.bili-mini-login-wrap,[role="dialog"][aria-modal="true"]')
      )
        return;
      handled = true;
      const page = key;
      try {
        await v.play();
      } catch (e) {
        if (
          e.name !== 'NotAllowedError' ||
          v.muted ||
          !v.paused ||
          !v.isConnected ||
          document.hidden ||
          lifetime.signal.aborted ||
          page !== route()
        )
          return;
        v.muted = true;
        try {
          await v.play();
        } catch {
          v.muted = false;
        }
      }
    }
    on(
      window,
      'pointerdown',
      (e) => {
        if (e.isTrusted && e.target.closest?.('.bpx-player-video-area,#bilibili-player')) intent();
      },
      { capture: true, passive: true }
    );
    on(
      window,
      'keydown',
      (e) => {
        if (e.isTrusted && [' ', 'k', 'K', 'MediaPlayPause', 'MediaPlay'].includes(e.key) && !editing(e))
          intent();
      },
      true
    );
    for (const name of ['play', 'canplay', 'loadedmetadata']) {
      on(
        document,
        name,
        (e) => {
          if (e.target instanceof HTMLVideoElement) start(e.target);
        },
        true
      );
    }
    on(document, 'visibilitychange', () => {
      if (!document.hidden && !handled && autoplay) {
        const video = mainVideo();
        if (video) start(video);
      }
    });
    const video = mainVideo();
    if (video) start(video);
  }

  function pauseInBackground() {
    let suspended;
    function suspend(video) {
      if (
        !document.hidden ||
        video.paused ||
        video.ended ||
        video === document.pictureInPictureElement ||
        video.remote?.state === 'connected' ||
        video.srcObject
      )
        return;
      suspended = { video, src: video.currentSrc, page: route() };
      video.pause();
    }
    function check() {
      if (document.hidden) {
        document.querySelectorAll(selector).forEach(suspend);
      } else if (suspended) {
        const { video, src, page } = suspended;
        suspended = null;
        if (
          video.isConnected &&
          video.paused &&
          !video.ended &&
          page === route() &&
          (!src || src === video.currentSrc)
        )
          video.play().catch(() => {});
      }
    }
    on(document, 'visibilitychange', check);
    on(document, 'leavepictureinpicture', check, true);
    on(
      document,
      'play',
      (e) => {
        if (e.target instanceof HTMLVideoElement && e.target.matches(selector)) suspend(e.target);
      },
      true
    );
    on(window, 'pagehide', () => {
      suspended = null;
    });
    check();
  }

  blPage.settings
    .then((prefs) => {
      if (!prefs?.enabled || !blConnected()) return;
      if (blPage.kind === 'later') return;
      const fixed = blPage.kind === 'watch';
      const options = { ...prefs };
      const runtime = { on, signal: lifetime.signal, mainVideo, prefs: options };
      const releaseSpace = blGestures({
        ...runtime,
        route,
        selector,
        editing,
        toggleFullscreen,
        display,
        inRange
      });
      const refreshAudio = blEqualizer(runtime);
      const showDownloads = fixed ? null : blDownloads(runtime);
      if (!fixed) blSpeedTest(runtime.signal);
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || lifetime.signal.aborted) return;
        if (changes.enabled?.newValue === false) {
          document.dispatchEvent(new Event('bl-stop-codec'));
          document.dispatchEvent(new Event('bl-compat-stop'));
          lifetime.abort();
          clearTimeout(timer);
          toast?.remove();
        }
        if (changes.reduceReports?.newValue === false) document.dispatchEvent(new Event('bl-reports-stop'));
        if (lifetime.signal.aborted) return;
        if (changes.speed) setMemory(changes.speed.newValue);
        if (changes.cdn)
          document.dispatchEvent(new CustomEvent('bl-route-set', { detail: changes.cdn.newValue || 'auto' }));
        if (changes.downloadTools) showDownloads?.(changes.downloadTools.newValue !== false);
        for (const key of [
          'holdRate',
          'holdSpace',
          'doubleClickDelay',
          'eqPreamp',
          'eqBands',
          'equalizer',
          'leveling'
        ]) {
          if (changes[key]) options[key] = blPreference(key, changes[key].newValue);
        }
        if (changes.holdSpace || changes.holdRate) releaseSpace();
        if (changes.leveling || changes.equalizer || changes.eqPreamp || changes.eqBands) refreshAudio();
      });
      if (!fixed) {
        if (prefs.reduceReports) document.dispatchEvent(new Event('bl-reports-start'));
        document.dispatchEvent(new CustomEvent('bl-route-set', { detail: prefs.cdn }));
        document.dispatchEvent(new Event('bl-compat-start'));
      }
      if (!fixed && prefs.efficientCodec) {
        const rate = prefs.keys && inRange(prefs.speed?.current) ? prefs.speed.current : 1;
        document.dispatchEvent(new CustomEvent('bl-efficient-codec', { detail: rate }));
      }
      if (prefs.pauseWhenHidden) pauseInBackground();
      // The fixed player never starts by itself. With autoplay off there's
      // no site script to suppress, and media keys must still start playback.
      if (!fixed || prefs.autoplay) configureStart(prefs.autoplay);
      if (fixed) {
        on(window, 'keydown', (e) => {
          if (
            e.defaultPrevented ||
            e.code !== 'Space' ||
            e.isComposing ||
            e.altKey ||
            e.ctrlKey ||
            e.metaKey ||
            e.shiftKey ||
            !e.isTrusted ||
            editing(e) ||
            e.target.closest?.('button,a,summary,[role=button],video')
          )
            return;
          const v = mainVideo();
          if (!v) return;
          e.preventDefault();
          if (e.repeat) return;
          if (v.paused) v.play().catch(() => {});
          else v.pause();
        });
      }
      if (!prefs.keys) return;
      setMemory(prefs.speed);
      // New videos inherit the saved value. Other running tabs keep their own playback rate.
      on(window, 'keydown', keydown, true);
      on(document, 'loadedmetadata', restore, true);
      on(document, 'playing', restore, true);
      document.querySelectorAll(selector).forEach((v) => restore({ target: v }));
      // Remember deliberate native menu choices, not temporary long-press acceleration.
      on(
        document,
        'click',
        (e) => {
          const item = e.target.closest?.('.bpx-player-ctrl-playbackrate-menu-item');
          if (!item || !e.isTrusted) return;
          const video = mainVideo();
          if (!video) return;
          const previous = video.playbackRate;
          setTimeout(() => {
            if (
              !lifetime.signal.aborted &&
              video.isConnected &&
              inRange(video.playbackRate) &&
              video.playbackRate !== previous
            )
              save(video.playbackRate, previous);
          }, 150);
        },
        true
      );
    })
    .catch(blReport);
})();
