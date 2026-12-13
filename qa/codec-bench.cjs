// Run serially with other browser tests stopped. CPU is the sum of process CPU
// seconds in this one isolated browser, not a reading of GPU or wall power.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const high = process.argv.includes('--high');
let reader;
const samples = [];
function startMonitor() {
  reader = spawn(
    'nvidia-smi',
    ['--query-gpu=utilization.decoder', '--format=csv,noheader,nounits', '-lms', '350'],
    { windowsHide: true }
  );
  reader.on('error', () => {
    reader = null;
  });
  reader.stdout.setEncoding('utf8');
  reader.stdout.on('data', (s) => {
    for (const val of s.trim().split(/\s+/)) if (/^\d+$/.test(val)) samples.push(Number(val));
  });
}
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      client = await ctx.newCDPSession(p);
    await p.setViewportSize({ width: 1920, height: 1080 });
    const browser = await ctx.browser().newBrowserCDPSession();
    const cpu = async () =>
      Object.fromEntries(
        (await browser.send('SystemInfo.getProcessInfo')).processInfo.map((item) => [item.id, item.cpuTime])
      );
    let decoder = {};
    client.on('Media.playerPropertiesChanged', ({ properties }) => {
      for (const { name, value } of properties) {
        if (['kVideoDecoderName', 'kIsPlatformVideoDecoder', 'kResolution'].includes(name))
          decoder[name] = value;
        if (name === 'kVideoTracks') {
          const track = JSON.parse(value)[0];
          decoder.track = track?.codec;
          decoder.profile = track?.profile;
        }
      }
    });
    await client.send('Media.enable');
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.set({ skipSponsors: false }));
    const base = 'https://www.bilibili.com/video/BV0000000000/';
    await p.route('**/*', (route) => {
      const url = route.request().url();
      if (url === base)
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><style>body{margin:0}video{width:100%;display:block}</style><main id="bilibili-player"><video muted></video></main>'
        });
      if (!/\/(av1|avc|hevc|avc60|hevc60|uhd60|uhd10)\.mp4$/.test(url)) return route.fulfill({ status: 204 });
      const f = fs.readFileSync('.work/' + url.split('/').pop());
      const offset = Number(
        route
          .request()
          .headers()
          .range?.match(/bytes=(\d+)/)?.[1] || 0
      );
      return route.fulfill({
        status: 206,
        headers: {
          'content-type': 'video/mp4',
          'accept-ranges': 'bytes',
          'content-range': 'bytes ' + offset + '-' + (f.length - 1) + '/' + f.length
        },
        body: f.subarray(offset)
      });
    });
    await p.goto(base);
    const sample = () =>
      p.evaluate(() => {
        const v = document.querySelector('video'),
          q = v.getVideoPlaybackQuality();
        return { time: v.currentTime, frames: q.totalVideoFrames, drops: q.droppedVideoFrames };
      });
    const rows = [];
    if (high) startMonitor();
    const plan = high
      ? [
          ['avc60', 1],
          ['hevc60', 1],
          ['uhd60', 1],
          ['uhd10', 1],
          ['hevc60', 2],
          ['uhd60', 1.5]
        ]
      : ['av1', 'hevc', 'avc', 'avc', 'hevc', 'av1'].map((codec) => [codec, 1]);
    for (const [codec, rate] of plan) {
      const uhd = codec.startsWith('uhd');
      await p.setViewportSize(uhd ? { width: 3840, height: 2160 } : { width: 1920, height: 1080 });
      decoder = {};
      await p.evaluate(async (codec) => {
        const v = document.querySelector('video');
        v.src = '/' + codec + '.mp4';
        await v.play();
      }, codec);
      await p.waitForFunction(() => document.querySelector('video').currentTime >= 1.25, null, {
        timeout: 9000
      });
      if (rate !== 1)
        await p.evaluate((rate) => {
          document.querySelector('video').playbackRate = rate;
        }, rate);
      const c1 = await cpu(),
        a = await sample(),
        first = samples.length;
      await p.waitForTimeout(high ? 3500 : 4300);
      const b = await sample(),
        c2 = await cpu();
      const delta = Object.keys(c1).reduce((sum, id) => sum + (id in c2 ? c2[id] - c1[id] : 0), 0);
      const row = {
        codec,
        rate,
        decoderUtil: high ? samples.slice(first) : undefined,
        ...decoder,
        seconds: +(b.time - a.time).toFixed(2),
        frames: b.frames - a.frames,
        dropped: b.drops - a.drops,
        cpuMs: Math.round(delta * 1000)
      };
      console.log(row);
      rows.push(row);
      fs.writeFileSync(process.env.REPORT || '.work/codec-bench.json', JSON.stringify(rows, null, 2));
      assert.equal(row.track, codec.startsWith('avc') ? 'h264' : codec === 'av1' ? 'av1' : 'hevc');
      assert.equal(row.kResolution, uhd ? '3840x2160' : '1920x1080');
      if (high) {
        assert.equal(row.kIsPlatformVideoDecoder, 'true');
        assert.ok(row.seconds > 3.15 * rate && row.frames > 170 * rate);
        continue;
      }
      assert.ok(row.frames >= 115 && row.seconds > 4 && row.seconds < 4.9 && row.cpuMs > 0);
    }
  } finally {
    reader?.kill();
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
