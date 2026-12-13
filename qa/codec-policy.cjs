// Replay device reports without assuming a specific GPU. Execute exactly the
// bundled MAIN-world adapter with an isolated Storage and document per case.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const code = fs.readFileSync(path.join(process.env.EXT_DIR || 'extension', 'content/main/codec.js'), 'utf8');
const key = 'bilibili_player_codec_prefer_type';
async function probe({
  stored = null,
  eco = [],
  rate = 1,
  width = 1920,
  dash,
  probeLog = [],
  slow = [],
  unavailable = false,
  throwing = false,
  late = false
} = {}) {
  class Storage {
    getItem(k) {
      return k === key ? stored : 'unrelated';
    }
  }
  const original = Storage.prototype.getItem;
  const store = new Storage();
  const document = new EventTarget(),
    window = new EventTarget();
  let calls = 0;
  window.localStorage = store;
  window.screen = { width, height: 1080 };
  if (dash) window.__playinfo__ = { data: { quality: 120, dash: { video: dash } } };
  window.MediaSource = { isTypeSupported: () => true };
  const navigator = unavailable
    ? {}
    : {
        mediaCapabilities: {
          async decodingInfo({ video }) {
            calls++;
            probeLog.push(video);
            if (throwing) throw Error('API unavailable');
            const codec = video.contentType.match(/"(.*?)\./)[1];
            return { supported: true, smooth: !slow.includes(codec), powerEfficient: eco.includes(codec) };
          }
        }
      };
  document.querySelector = () => null;
  vm.runInNewContext(code, {
    document,
    Storage,
    window,
    navigator,
    MediaSource: window.MediaSource,
    performance: { now: () => (late ? 4000 : 8) },
    AbortController,
    setTimeout,
    clearTimeout
  });
  document.dispatchEvent(Object.assign(new Event('bl-efficient-codec'), { detail: rate }));
  await new Promise((resolve) => setImmediate(resolve));
  const value = store.getItem(key);
  assert.equal(store.getItem('other'), 'unrelated');
  assert.equal(new Storage().getItem(key), stored);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(Storage.prototype.getItem, original);
  assert.equal(store.getItem(key), stored);
  return { value, calls };
}
test('use only smooth, efficient choices and leave ties or unknowns native', async () => {
  assert.equal((await probe({ eco: ['av01', 'avc1'] })).value, '3');
  assert.equal((await probe({ eco: ['hvc1', 'avc1'] })).value, '1');
  assert.equal((await probe({ eco: ['hvc1', 'avc1'], slow: ['hvc1'] })).value, '2');
  for (const prefs of [
    {},
    { unavailable: true },
    { throwing: true },
    { late: true, eco: ['avc1'] },
    { eco: ['av01', 'hvc1', 'avc1'] }
  ])
    assert.equal((await probe(prefs)).value, null);
});
test('explicit settings bypass capability calls', async () => {
  for (const stored of ['1', '2', '3', 'future'])
    assert.deepEqual(await probe({ stored }), { value: stored, calls: 0 });
});

test('4K display, 2x playback and exact 10-bit DASH metadata', async () => {
  const probeLog = [];
  assert.equal((await probe({ eco: ['hvc1', 'avc1'], width: 3840, rate: 2, probeLog })).value, '1');
  assert.equal(probeLog.length, 3);
  assert.ok(probeLog.every((t) => t.framerate === 120 && t.width === 3840 && t.height === 2160));
  const base = { id: 120, width: 3840, height: 2160, frameRate: '60000/1001', bandwidth: 20000000 };
  const dash = [
    { ...base, codecs: 'av01.0.13M.10' },
    { ...base, codecs: 'hvc1.2.4.L153.B0' },
    { ...base, codecs: 'avc1.64002A', id: 80, bandwidth: 500000 }
  ];
  probeLog.length = 0;
  assert.equal((await probe({ eco: ['hvc1', 'avc1'], dash, probeLog })).value, '1');
  assert.equal(probeLog.length, 2);
  assert.ok(probeLog.every((t) => t.framerate > 59.9 && t.framerate < 60));
  assert.ok(probeLog[1].contentType.includes('hvc1.2.4.L153.B0'));
  assert.equal((await probe({ eco: ['avc1'], dash })).value, null);
  assert.equal((await probe({ eco: ['avc1'], dash: [dash[0]] })).calls, 0);
});
