// Real player and decoder checks. Each trial uses a new browser profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const start = require('./start.cjs');
const url = 'https://www.bilibili.com/video/BV1gA1LzxENZ/';
const key = 'bilibili_player_codec_prefer_type';
async function trial(mode) {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    const c = await ctx.newCDPSession(p);
    const media = {};
    const errors = [];
    c.on('Runtime.exceptionThrown', ({ exceptionDetails: e }) => {
      if ((e.exception?.description || '').includes('chrome-extension://')) errors.push(e.text);
    });
    c.on('Media.playerPropertiesChanged', ({ properties }) => {
      for (const { name, value } of properties) {
        if (/^k(VideoDecoderName|IsPlatformVideoDecoder|Resolution)$/.test(name)) media[name] = value;
        if (name === 'kVideoTracks') media.track = JSON.parse(value)[0]?.codec;
      }
    });
    for (const api of ['Runtime', 'Media', 'Performance']) await c.send(api + '.enable');
    await ctx
      .serviceWorkers()[0]
      .evaluate(
        (mode) =>
          chrome.storage.local.set({
            efficientCodec: mode !== 'native',
            speed: mode === 'fast' ? { current: 2, last: 2 } : null
          }),
        mode
      );
    const manual = { avc: '2', hevc: '1', av1: '3' }[mode] || null;
    await p.addInitScript(
      ({ key, manual }) => {
        if (location.hostname !== 'www.bilibili.com') return;
        if (manual) localStorage.setItem(key, manual);
        window.qaRead = Storage.prototype.getItem;
      },
      { key, manual }
    );
    if (mode === 'fast')
      await c.send('Emulation.setDeviceMetricsOverride', {
        width: 1920,
        height: 1080,
        deviceScaleFactor: 2,
        mobile: false,
        screenWidth: 1920,
        screenHeight: 1080
      });
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(
      () => document.querySelector('.bpx-player-video-wrap video')?.readyState >= 2,
      null,
      { timeout: 18000 }
    );
    await p.waitForTimeout(2600);
    await require('./guest.cjs')(p);
    await p.waitForFunction(
      () => document.querySelector('.bpx-player-video-wrap video')?.currentTime > 1.5,
      null,
      { timeout: 18000 }
    );
    const metrics = async () =>
      Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const sample = () =>
      p.evaluate((key) => {
        const v = document.querySelector('.bpx-player-video-wrap video'),
          q = v.getVideoPlaybackQuality();
        return {
          rate: v.playbackRate,
          frames: q.totalVideoFrames,
          drops: q.droppedVideoFrames,
          at: v.currentTime,
          err: v.error?.code,
          saved: localStorage.getItem(key),
          restored: window.qaRead === Storage.prototype.getItem,
          radio: document.querySelector('.bpx-player-ctrl-setting-codec input:checked')?.value
        };
      }, key);
    // Use the same timestamp after page initialization for every codec.
    await p
      .locator('.bpx-player-video-wrap video')
      .first()
      .evaluate(async (v) => {
        v.currentTime = 10;
        await v.play();
      });
    await p.waitForFunction(
      () => {
        const v = document.querySelector('.bpx-player-video-wrap video');
        return !v.seeking && v.currentTime >= 11 && !v.paused;
      },
      null,
      { timeout: 15000 }
    );
    const a = await sample(),
      m = await metrics();
    await p.waitForTimeout(5000);
    const b = await sample(),
      n = await metrics();
    const row = {
      mode,
      rate: b.rate,
      ...media,
      saved: b.saved,
      restored: b.restored,
      radio: b.radio,
      startupDrops: a.drops,
      frames: b.frames - a.frames,
      dropped: b.drops - a.drops,
      seconds: +(b.at - a.at).toFixed(2),
      taskMs: Math.round((n.TaskDuration - m.TaskDuration) * 1000),
      styleMs: Math.round((n.RecalcStyleDuration - m.RecalcStyleDuration) * 1000)
    };
    console.log(row);
    assert.deepEqual(errors, []);
    assert.equal(b.err, undefined);
    assert.equal(b.restored, true);
    if (manual) {
      // The native player can consume an explicit choice and reset the key to 0.
      // Check the selected radio AND the actual track, including that case.
      assert.ok([manual, '0'].includes(b.saved));
      assert.equal(b.radio, manual);
      assert.equal(media.track, mode === 'avc' ? 'h264' : mode);
    } else {
      assert.ok(b.saved === null || b.saved === '0');
    }
    if (mode === 'fast') assert.equal(row.rate, 2);
    assert.ok(row.frames > 90 && row.seconds > 4.2 && media.kVideoDecoderName);
    return row;
  } finally {
    await ctx.close();
  }
}
(async () => {
  const rows = [];
  for (const mode of process.argv.length > 3
    ? process.argv.slice(3)
    : ['native', 'auto', 'avc', 'hevc', 'av1', 'auto', 'native']) {
    rows.push(await trial(mode));
    fs.writeFileSync(
      process.env.REPORT || '.work/playback-' + process.argv[2] + '.json',
      JSON.stringify(rows, null, 2)
    );
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
