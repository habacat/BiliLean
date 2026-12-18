function blGestures({
  on,
  signal,
  mainVideo,
  route,
  selector,
  editing,
  toggleFullscreen,
  display,
  inRange,
  prefs
}) {
  // Browser fullscreen fires fullscreenchange. The site's web fullscreen
  // only changes data-screen, including while the video is paused.
  function fullscreenCursor() {
    let player, surface, timer;
    const screen = new MutationObserver(sync);
    function reveal() {
      clearTimeout(timer);
      surface?.removeAttribute('data-bl-cursor-idle');
    }
    function wake(event) {
      if (!surface || event?.pointerType === 'touch') return;
      reveal();
      timer = setTimeout(() => surface.setAttribute('data-bl-cursor-idle', ''), 600);
    }
    function sync() {
      reveal();
      const full = document.fullscreenElement;
      surface =
        full && (full.contains(player) || player?.contains(full))
          ? full
          : player?.matches('[data-screen="web"],[data-screen="full"]')
            ? player
            : null;
      wake();
    }
    function bind() {
      if (signal.aborted) return;
      const next = mainVideo()?.closest('.bpx-player-container, #bilibili-player');
      if (player !== next) {
        screen.disconnect();
        player = next;
        if (player) screen.observe(player, { attributes: true, attributeFilter: ['data-screen'] });
      }
      sync();
    }
    blPage.ready.then(bind);
    on(document, 'loadedmetadata', bind, true);
    on(document, 'fullscreenchange', bind);
    for (const name of ['pointermove', 'pointerdown'])
      on(window, name, wake, { capture: true, passive: true });
    on(window, 'blur', reveal);
    on(window, 'focus', wake);
    signal.addEventListener(
      'abort',
      () => {
        screen.disconnect();
        reveal();
      },
      { once: true }
    );
  }

  function enableMouse() {
    // Only the picture surface. Native controls, links, popups, and drag gestures keep their handlers.
    const surface = [
      '.bpx-player-video-area',
      '.bpx-player-video-perch',
      '.bpx-player-video-wrap',
      '.bpx-player-video-wrap video',
      '.bpx-player-video-poster',
      '.bpx-player-visual-wrap',
      '.bpx-player-visual-pixel',
      '.bpx-player-state-play',
      '.bpx-player-state-play *',
      '.bpx-player-render-dm-wrap',
      '.bpx-player-dm-mask-wrap',
      '.bpx-player-row-dm-wrap'
    ].join(',');
    let first, down, switching;
    function cancel() {
      if (first) clearTimeout(first.timer);
      first = down = switching = null;
    }
    function target(e) {
      if (
        !e.isTrusted ||
        e.button !== 0 ||
        e.pointerType === 'touch' ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.metaKey ||
        !(e.target instanceof Element) ||
        !e.target.matches(surface)
      )
        return null;
      const area = e.target.closest('.bpx-player-video-area');
      if (!area) return null;
      // During a quality switch the player preloads another video in the
      // same wrapper. Prefer the clicked picture over that hidden buffer.
      const video =
        e.target instanceof HTMLVideoElement
          ? e.target
          : area.querySelector('.bpx-player-video-wrap video:not(.bpx-player-seamless-replacement)') ||
            area.querySelector('video');
      return video?.matches(selector) ? video : null;
    }
    function setPaused(video, paused) {
      if (paused) video.pause();
      else video.play().catch(() => {});
    }
    function sameMedia(entry) {
      return (
        entry.video.isConnected &&
        !entry.video.ended &&
        entry.src === entry.video.currentSrc &&
        entry.page === route()
      );
    }
    function preservePlayback(entry) {
      if (entry.video.paused !== entry.paused && sameMedia(entry) && !document.hidden)
        setPaused(entry.video, entry.paused);
    }
    // The native player can change playback during its own fullscreen transition.
    // Recheck once after its handlers, unless the user has already acted again.
    on(document, 'fullscreenchange', () => {
      const entry = switching;
      if (!entry) return;
      requestAnimationFrame(() => {
        if (entry !== switching) return;
        switching = null;
        if (performance.now() - entry.switchedAt < 1000) preservePlayback(entry);
      });
    });
    on(window, 'keydown', cancel, true);
    on(document, 'visibilitychange', () => {
      if (document.hidden) cancel();
    });
    on(
      window,
      'pointerdown',
      (e) => {
        if (!e.isTrusted) return;
        const video = target(e);
        // Resolve the pending click on button down. The second press can
        // start inside the interval and finish well after the timer expires.
        const previous = first;
        cancel();
        if (!video) return;
        down = { video, paused: video.paused, x: e.clientX, y: e.clientY, time: e.timeStamp };
        if (previous?.video === video && e.timeStamp - previous.time <= previous.delay)
          down.previous = previous;
      },
      { capture: true, passive: true }
    );
    on(
      window,
      'click',
      (e) => {
        if (!e.isTrusted) return;
        const video = target(e);
        const press = down;
        down = null;
        if (!video || !e.detail || !video.isConnected || video.ended) {
          cancel();
          return;
        }
        if (
          press?.video === video &&
          (e.timeStamp - press.time > 450 ||
            Math.abs(e.clientX - press.x) > 6 ||
            Math.abs(e.clientY - press.y) > 6)
        )
          return;
        e.stopImmediatePropagation();
        e.preventDefault();
        const previous = press?.previous;
        const pair =
          previous &&
          previous.video === video &&
          sameMedia(previous) &&
          (e.detail % 2 === 0 ||
            (Math.abs(press.x - previous.x) <= 5 && Math.abs(press.y - previous.y) <= 5));
        cancel();
        if (pair) {
          preservePlayback(previous);
          switching = previous;
          previous.switchedAt = performance.now();
          toggleFullscreen(video);
          return;
        }
        const entry = (first = {
          video,
          src: video.currentSrc,
          page: route(),
          paused: press?.video === video ? press.paused : video.paused,
          x: e.clientX,
          y: e.clientY,
          delay: prefs.doubleClickDelay,
          time: e.timeStamp
        });
        entry.timer = setTimeout(() => {
          if (entry !== first) return;
          first = null;
          if (!sameMedia(entry) || document.hidden || video.paused !== entry.paused) return;
          setPaused(video, !entry.paused);
        }, entry.delay);
      },
      true
    );
    on(
      window,
      'dblclick',
      (e) => {
        if (!target(e)) return;
        e.stopImmediatePropagation();
        e.preventDefault();
      },
      true
    );
    signal.addEventListener('abort', cancel, { once: true });
    on(window, 'pagehide', cancel);
    on(window, 'pointercancel', cancel, true);
    window.navigation?.addEventListener(
      'currententrychange',
      () => {
        const entry = first || switching;
        if (entry && entry.page !== route()) cancel();
      },
      { signal }
    );
    on(
      document,
      'emptied',
      (e) => {
        if (e.target === first?.video || e.target === switching?.video) cancel();
      },
      true
    );
  }

  function spaceHold(prefs) {
    let press;
    function finish(shortcut = false) {
      if (!press) return;
      const { video, initial, target, timer, src, page, fast } = press;
      press = null;
      clearTimeout(timer);
      if (fast && video.playbackRate === target) video.playbackRate = initial;
      if (
        shortcut &&
        !fast &&
        video.isConnected &&
        !video.paused &&
        src === video.currentSrc &&
        page === route()
      )
        video.pause();
    }
    on(
      window,
      'keydown',
      (e) => {
        if (!e.isTrusted || e.code !== 'Space') return;
        if (
          !press &&
          (e.repeat ||
            e.ctrlKey ||
            e.altKey ||
            e.metaKey ||
            e.shiftKey ||
            e.isComposing ||
            e.defaultPrevented ||
            !prefs.holdSpace ||
            editing(e) ||
            e.target.closest?.('button,a[href],[role="button"],[role="slider"],summary'))
        )
          return;
        const video = press?.video || mainVideo();
        if (!press && (!video || video.paused || video.ended)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (press) return;
        const state = (press = {
          video,
          initial: video.playbackRate,
          target: inRange(prefs.holdRate) ? prefs.holdRate : 2.5,
          src: video.currentSrc,
          page: route()
        });
        state.timer = setTimeout(() => {
          if (
            !video.isConnected ||
            video.paused ||
            video.ended ||
            state.src !== video.currentSrc ||
            state.page !== route()
          )
            return finish();
          state.fast = true;
          video.playbackRate = state.target;
          display(video, state.target);
        }, 300);
      },
      true
    );
    on(
      window,
      'keyup',
      (e) => {
        if (!e.isTrusted || e.code !== 'Space' || !press) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(true);
      },
      true
    );
    for (const type of ['blur', 'pagehide']) on(window, type, () => finish());
    on(document, 'visibilitychange', () => {
      if (document.hidden) finish();
    });
    for (const type of ['pause', 'emptied', 'ended'])
      on(
        document,
        type,
        (e) => {
          if (e.target === press?.video) finish();
        },
        true
      );
    signal.addEventListener('abort', () => finish(), { once: true });
    return () => finish();
  }

  fullscreenCursor();
  enableMouse();
  return spaceHold(prefs);
}
