// One reversible hook. Each adapter returns a replacement [method, URL] or
// leaves this request untouched. Only report and media adapters opt in.
const blWatchXHR = (() => {
  'use strict';
  const hooks = new Set();
  let restore;
  return (hook) => {
    if (!hooks.size) {
      const proto = XMLHttpRequest.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'open');
      if (!descriptor?.writable || typeof descriptor.value !== 'function') return () => {};
      const original = descriptor.value;
      function open(method, url, ...rest) {
        for (const adapt of hooks) {
          const replacement = adapt(this, method, url);
          if (replacement) return Reflect.apply(original, this, [...replacement, ...rest]);
        }
        return Reflect.apply(original, this, arguments);
      }
      Object.defineProperty(proto, 'open', { ...descriptor, value: open });
      restore = () => {
        if (proto.open === open) Object.defineProperty(proto, 'open', descriptor);
      };
    }
    hooks.add(hook);
    return () => {
      if (hooks.delete(hook) && !hooks.size) restore();
    };
  };
})();

// Playback adapters can start and stop in any order. A single fetch wrapper
// avoids restoring a stale wrapper after the other feature has been disabled.
// An adapter may supply a response or passively watch the original promise.
const blWatchFetch = (() => {
  const hooks = new Set();
  let restore;
  return (hook) => {
    if (!hooks.size) {
      const descriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
      if (!descriptor?.writable || typeof descriptor.value !== 'function') return () => {};
      const original = descriptor.value;
      function fetch(input, init) {
        const url = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
        const observers = [];
        if (typeof url === 'string') {
          for (const adapter of hooks) {
            const handler = adapter(url, input, init);
            if (typeof handler === 'function') observers.push(handler);
            else if (handler) return handler;
          }
        }
        const result = Reflect.apply(original, this, arguments);
        for (const read of observers) result.then(read).catch(() => {});
        return result;
      }
      Object.defineProperty(window, 'fetch', { ...descriptor, value: fetch });
      restore = () => {
        if (window.fetch === fetch && Object.getOwnPropertyDescriptor(window, 'fetch')?.writable)
          Object.defineProperty(window, 'fetch', descriptor);
      };
    }
    hooks.add(hook);
    return () => {
      if (hooks.delete(hook) && !hooks.size) restore();
    };
  };
})();
