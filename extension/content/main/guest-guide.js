// Only retire the site's optional guest reminders. Keep login, account state,
// playback permissions, time-limited previews and verification entirely native.
(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  if (!location.pathname.startsWith('/video/')) return;
  document.addEventListener(
    'bl-guest-start',
    () => {
      const scope = new AbortController();
      let timer,
        attempts = 0;
      function retire() {
        clearTimeout(timer);
        if (scope.signal.aborted) return;
        const app = document.getElementById('app')?.__vue__;
        if (app?.user?.isLogin || app?.loginSucceeded) return;
        if (app?._loginStrategiesStarted && app.user?.isLogin === false) {
          if (typeof app.destroyEveryPlayInternval === 'function') app.destroyEveryPlayInternval();
          if (typeof app.destroyBackBlock === 'function') app.destroyBackBlock();
          return;
        }
        if (++attempts < 10) timer = setTimeout(retire, Math.min(2000, 80 * 2 ** attempts));
      }
      function prepare(event) {
        if (event && event.target !== window && event.target?.tagName !== 'VIDEO') return;
        attempts = 0;
        retire();
      }
      for (const type of ['loadeddata', 'pageshow']) {
        window.addEventListener(type, prepare, { capture: true, signal: scope.signal });
      }
      document.addEventListener(
        'bl-guest-stop',
        () => {
          scope.abort();
          clearTimeout(timer);
        },
        { once: true }
      );
      prepare();
    },
    { once: true }
  );
})();
