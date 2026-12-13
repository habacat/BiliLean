// Replay only the optional reminder lifecycle, with no network or user state.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const script = fs.readFileSync(
  path.resolve(process.env.EXT_DIR || 'extension', 'content/main/guest-guide.js'),
  'utf8'
);
function setup({ guest = true, ready = true, pathname = '/video/BV0000000000/' } = {}) {
  const document = new EventTarget(),
    window = new EventTarget(),
    timers = new Map(),
    calls = [];
  const app = {
    user: { isLogin: !guest },
    _loginStrategiesStarted: ready,
    destroyEveryPlayInternval: () => calls.push('periodic'),
    destroyBackBlock: () => calls.push('background'),
    destroyTrialPlay: () => assert.fail('Trial policy must stay native'),
    clearLoginStrategies: () => assert.fail('Must not disable login as a whole'),
    player: { pause: () => assert.fail('Unexpected pause'), play: () => assert.fail('Unexpected play') }
  };
  document.getElementById = (id) => (id === 'app' ? { __vue__: app } : null);
  let id = 0;
  vm.runInNewContext(script, {
    document,
    window,
    location: { pathname },
    AbortController,
    setTimeout: (fn) => {
      timers.set(++id, fn);
      return id;
    },
    clearTimeout: (key) => timers.delete(key)
  });
  const emit = (kind) => document.dispatchEvent(new Event('bl-guest-' + kind));
  return { app, window, timers, calls, emit };
}
test('only the two optional visitor reminders are retired', () => {
  const f = setup();
  assert.deepEqual(f.calls, []);
  f.emit('start');
  assert.deepEqual(f.calls, ['periodic', 'background']);
  assert.equal(f.app.user.isLogin, false);
  f.emit('stop');
  f.window.dispatchEvent(new Event('pageshow'));
  assert.equal(f.calls.length, 2);
});
test('signed-in sessions, trials and unrelated routes are untouched', () => {
  for (const opts of [
    { guest: false },
    { pathname: '/list/watchlater' },
    { pathname: '/bangumi/play/ep123' }
  ]) {
    const f = setup(opts);
    f.emit('start');
    assert.deepEqual(f.calls, []);
    assert.equal(f.timers.size, 0);
  }
  const trial = setup();
  delete trial.app.destroyEveryPlayInternval;
  trial.emit('start');
  assert.deepEqual(trial.calls, ['background']);
});
test('late app initialization has a bounded wait and honors disable', () => {
  const f = setup({ ready: false });
  f.emit('start');
  assert.equal(f.timers.size, 1);
  f.app._loginStrategiesStarted = true;
  f.timers.values().next().value();
  assert.deepEqual(f.calls, ['periodic', 'background']);
  const early = setup({ ready: false });
  early.emit('start');
  early.emit('stop');
  assert.equal(early.timers.size, 0);
  const missing = setup({ ready: false });
  missing.emit('start');
  for (let i = 0; i < 12 && missing.timers.size; i++) missing.timers.values().next().value();
  assert.equal(missing.timers.size, 0);
  assert.deepEqual(missing.calls, []);
});
