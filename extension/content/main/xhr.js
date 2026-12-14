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
