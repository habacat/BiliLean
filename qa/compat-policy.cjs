// The adapters must fail open when the site changes. All cases are isolated.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const code = fs.readFileSync(
  path.resolve(process.env.EXT_DIR || 'extension', 'content/main/video-compat.js'),
  'utf8'
);
const src = 'https://s1.hdslb.com/bfs/static/player/main/widgets/npd.common-helper.fixture.js';
function fixture(allow = false) {
  const window = new EventTarget(),
    document = new EventTarget();
  const calls = { unload: [], idle: 0, frame: 0, report: 0, regular: 0, init: 0 };
  const nativeUnload = (fn) => calls.unload.push(fn);
  Object.defineProperty(window, 'onunload', { get: () => null, set: nativeUnload, configurable: true });
  document.featurePolicy = { features: () => ['unload'], allowsFeature: () => allow };
  const frame = (window.requestAnimationFrame = (callback) => {
    calls.frame++;
    callback(0);
    return 14;
  });
  const idle = (window.requestIdleCallback = (callback) => {
    calls.idle++;
    callback({});
    return 15;
  });
  const context = vm.createContext({
    window,
    document,
    location: { pathname: '/video/BV0000000000/' },
    Event,
    AbortController,
    setTimeout,
    clearTimeout,
    calls
  });
  vm.runInContext(code, context);
  document.dispatchEvent(new Event('bl-compat-start'));
  const finish = () => {
    document.dispatchEvent(new Event('bl-compat-stop'));
    assert.equal(window.requestIdleCallback, idle);
    assert.equal(window.requestAnimationFrame, frame);
    assert.equal(Object.getOwnPropertyDescriptor(window, 'onunload').set, nativeUnload);
  };
  return { calls, window, document, context, finish };
}
test('unrelated jobs, including a matching timeout, run normally', () => {
  const f = fixture();
  try {
    const result = vm.runInContext(
      'window.requestIdleCallback(()=>{window.requestAnimationFrame(()=>{calls.regular++})},{timeout:5000})',
      f.context,
      { filename: src }
    );
    assert.equal(result, 15);
    assert.equal(f.calls.regular, 1);
    const unrelated = () => {};
    f.window.onunload = unrelated;
    assert.deepEqual(f.calls.unload, [unrelated]);
  } finally {
    f.finish();
  }
});
test('only the disabled close-page reporter is omitted', () => {
  function close() {
    return ['video_close_page', 'isPlayerMediaLoaded', 'reportObserver'];
  }
  for (const allow of [true, false]) {
    const f = fixture(allow);
    try {
      f.window.onunload = close;
      assert.deepEqual(f.calls.unload, allow ? [close] : []);
    } finally {
      f.finish();
    }
  }
});
test('skip only the known device report on the player source', () => {
  const callback =
    'window.requestIdleCallback(()=>window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>{const label={freshRate:60};calls.report++;if(false){reportDeviceScore();getBrowserCodecInfo();O_Device_Info()}})),{timeout:5000})';
  for (const [file, expected] of [
    [src, 0],
    ['https://www.bilibili.com/other.js', 1]
  ]) {
    const f = fixture();
    try {
      vm.runInContext(callback, f.context, { filename: file });
      assert.equal(f.calls.report, expected);
      assert.equal(
        f.window.requestAnimationFrame(() => f.calls.regular++),
        14
      );
      assert.equal(f.calls.regular, 1);
    } finally {
      f.finish();
    }
  }
});
test('do not replace a hook installed by a later component', () => {
  const f = fixture(),
    other = () => {};
  const idle = f.window.requestIdleCallback;
  f.window.requestIdleCallback = other;
  f.document.dispatchEvent(new Event('bl-compat-stop'));
  assert.equal(f.window.requestIdleCallback, other);
  assert.ok(idle !== other);
});
