// Only the ordinary watch page uses this header/analytics pair. Leave native
// logging, site permissions and other events untouched. Remove adapters on use.
(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  if (!location.pathname.startsWith('/video/')) return;
  function install() {
    const scope = new AbortController();
    const { signal } = scope;
    const release = () => scope.abort();
    const timer = setTimeout(release, 20000);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    window.addEventListener('pagehide', release, { signal, once: true });
    document.addEventListener('bl-compat-stop', release, { signal, once: true });

    // This exact device-report job asks the browser about a list of codecs
    // synchronously on the frame thread five seconds after startup. It does
    // not participate in selecting a stream. Keep normal idle and frame jobs
    // untouched. Install the frame guard only during this idle callback.
    const idle = window.requestIdleCallback;
    if (typeof idle === 'function') {
      const sourceOf = Function.prototype.toString;
      function restoreIdle() {
        if (window.requestIdleCallback === schedule) window.requestIdleCallback = idle;
      }
      function schedule(callback, options) {
        if (
          options?.timeout !== 5000 ||
          typeof callback !== 'function' ||
          !/\/player\/main\/widgets\/npd\.common-helper[.][\w-]+\.js/.test(new Error().stack || '')
        ) {
          return Reflect.apply(idle, this, arguments);
        }
        return Reflect.apply(idle, this, [
          function (deadline) {
            if (signal.aborted) return callback.call(this, deadline);
            const frame = window.requestAnimationFrame;
            function enqueue(job) {
              if (typeof job === 'function') {
                const source = sourceOf.call(job);
                if (
                  source.includes('reportDeviceScore()') &&
                  source.includes('getBrowserCodecInfo()') &&
                  source.includes('O_Device_Info') &&
                  source.includes('freshRate:') &&
                  source.includes('requestAnimationFrame(')
                ) {
                  restoreIdle();
                  return frame.call(window, () => {});
                }
              }
              return Reflect.apply(frame, this, arguments);
            }
            window.requestAnimationFrame = enqueue;
            try {
              return callback.call(this, deadline);
            } finally {
              if (window.requestAnimationFrame === enqueue) window.requestAnimationFrame = frame;
            }
          },
          options
        ]);
      }
      window.requestIdleCallback = schedule;
      signal.addEventListener('abort', restoreIdle, { once: true });
    }

    // This Chromium policy rejects registration itself. Skip only Bilibili's
    // obsolete close-page analytics callback, never substitute another beacon.
    const policy = document.featurePolicy;
    const prop = Object.getOwnPropertyDescriptor(window, 'onunload');
    if (
      policy?.features?.().includes('unload') &&
      !policy.allowsFeature('unload') &&
      prop?.configurable &&
      prop.set &&
      window.onunload == null
    ) {
      function restore() {
        if (Object.getOwnPropertyDescriptor(window, 'onunload')?.set === setUnload)
          Object.defineProperty(window, 'onunload', prop);
      }
      function setUnload(value) {
        if (typeof value === 'function') {
          const source = Function.prototype.toString.call(value);
          if (
            source.includes('video_close_page') &&
            source.includes('isPlayerMediaLoaded') &&
            source.includes('reportObserver')
          ) {
            restore();
            return;
          }
        }
        return prop.set.call(this, value);
      }
      Object.defineProperty(window, 'onunload', { ...prop, set: setUnload });
      signal.addEventListener('abort', restore, { once: true });
    }

    // The video wrapper still passes a legacy option to the v3 header. Its
    // initializer spreads every enumerable property into Vue's fragment root.
    // Keep direct access for the wrapper, but exclude this obsolete prop from
    // that one spread. Do not rewrite the bundle or the global constructor.
    function onLoad(event) {
      const el = event.target;
      if (
        !(el instanceof HTMLScriptElement) ||
        !/^https:\/\/s1\.hdslb\.com\/bfs\/seed\/laputa-header\/bili-header\.umd\.js(?:[?#]|$)/.test(el.src)
      )
        return;
      const proto = window.BiliHeader?.prototype;
      const original = proto?._initHeaderV3;
      if (
        typeof original !== 'function' ||
        Function.prototype.toString.call(original).includes('beforeSearch')
      )
        return;
      const descriptor = Object.getOwnPropertyDescriptor(proto, '_initHeaderV3');
      if (!descriptor?.writable) return;
      function restore() {
        if (proto._initHeaderV3 === init) proto._initHeaderV3 = original;
      }
      function init(mount) {
        restore();
        const config = this.config;
        const prop = Object.getOwnPropertyDescriptor(config || {}, 'beforeSearch');
        if (
          mount?.id !== 'biliMainHeader' ||
          config?.headerType !== 'mini' ||
          config.forceVersion !== 3 ||
          typeof prop?.value !== 'function' ||
          !prop.configurable ||
          !prop.enumerable
        )
          return Reflect.apply(original, this, arguments);
        Object.defineProperty(config, 'beforeSearch', { ...prop, enumerable: false });
        try {
          return Reflect.apply(original, this, arguments);
        } finally {
          Object.defineProperty(config, 'beforeSearch', prop);
        }
      }
      proto._initHeaderV3 = init;
      signal.addEventListener('abort', restore, { once: true });
      document.removeEventListener('load', onLoad, true);
    }
    document.addEventListener('load', onLoad, { capture: true, signal });
  }
  document.addEventListener('bl-compat-start', install, { once: true });
})();
