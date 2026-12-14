// Ordinary video pages also send logs directly from the player.
(() => {
  'use strict';
  if (!location.pathname.startsWith('/video/')) return;

  // Match only the known log collectors, including protocol-relative URLs.
  // Never inspect payloads, query parameters, cookies or caller stacks.
  function isLog(input) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
    return /^(?:https:)?\/\/data\.bilibili\.com\/(?:(?:v2\/)?log\/web|log\/pbweb\/(?:un)?realtime)(?:[?#]|$)/.test(
      url
    );
  }

  function install() {
    const restore = [];
    let active = true;
    function replace(target, key, value) {
      const previous = Object.getOwnPropertyDescriptor(target, key);
      if (previous && !previous.writable) return;
      if (!previous && !Object.isExtensible(target)) return;
      Object.defineProperty(
        target,
        key,
        previous
          ? { ...previous, value }
          : {
              value,
              writable: true,
              configurable: true,
              enumerable: true
            }
      );
      restore.push(() => {
        const current = Object.getOwnPropertyDescriptor(target, key);
        if (current?.value !== value || (!current.configurable && !current.writable)) return;
        if (previous) Object.defineProperty(target, key, { value: previous.value });
        else if (current.configurable) delete target[key];
      });
    }
    function stop() {
      active = false;
      document.removeEventListener('bl-compat-stop', stop);
      document.removeEventListener('bl-reports-stop', stop);
      for (const undo of restore) undo();
    }
    document.addEventListener('bl-compat-stop', stop);
    document.addEventListener('bl-reports-stop', stop);

    // The native player also sends its own logs without either reporter.
    const beacon = navigator.sendBeacon;
    if (typeof beacon === 'function')
      replace(navigator, 'sendBeacon', function sendBeacon(url) {
        if (active && isLog(url)) return true;
        return Reflect.apply(beacon, this, arguments);
      });
    const request = window.fetch;
    replace(window, 'fetch', function fetch(input, init) {
      if (active && isLog(input instanceof Request ? input.url : input)) {
        const signal = init?.signal ?? input?.signal;
        if (signal?.aborted) return Promise.reject(signal.reason);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Reflect.apply(request, this, arguments);
    });
    const xhr = XMLHttpRequest.prototype;
    const open = xhr.open;
    replace(xhr, 'open', function openLog(method, url, ...rest) {
      // Keep native readyState, abort, timeout and load events (including XHR reuse).
      if (active && isLog(url) && /^(get|post)$/i.test(method))
        return Reflect.apply(open, this, ['GET', 'data:application/json,%7B%7D', ...rest]);
      return Reflect.apply(open, this, arguments);
    });
  }
  document.addEventListener('bl-reports-start', install, { once: true });
})();
