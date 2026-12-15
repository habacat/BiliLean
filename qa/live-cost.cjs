// Compare the same public room in fresh guest profiles, with only the
// live switch changed. Record counts only, never media URLs or page content.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const home = 'https://live.bilibili.com/';
const results = [];
let room = process.env.LIVE_ROOM;
if (room) assert.match(room, /^[1-9]\d{0,18}$/);
async function measure(lean) {
  const ctx = await start();
  try {
    const popup = await ctx.newPage();
    await popup.goto(ctx.popupURL);
    await popup.waitForSelector('#live:enabled');
    await popup.setChecked('#live', lean);
    await popup.waitForSelector('#enabled:enabled');
    await popup.close();
    for (const page of ['directory', 'room']) {
      const p = await ctx.newPage();
      const client = await ctx.newCDPSession(p);
      await client.send('Performance.enable');
      const scriptTime = async () =>
        (await client.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value;
      let scripts = 0;
      const count = (r) => {
        if (r.ok() && r.request().resourceType() === 'script' && r.url().startsWith('https://')) scripts++;
      };
      p.on('response', count);
      const before = await scriptTime();
      const response = await p.goto(page === 'directory' ? home : home + room, {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      assert.ok(response.ok());
      if (page === 'directory' && lean) {
        await p.waitForSelector('main article > a', { timeout: 16000 });
        if (!room) {
          const first = await p.locator('main article > a').first().getAttribute('href');
          room = new URL(first).pathname.slice(1);
          assert.match(room, /^[1-9]\d{0,18}$/);
        }
      }
      if (page === 'room') {
        await p.waitForFunction(
          () =>
            [...document.querySelectorAll('video')].some(
              (v) => !v.paused && v.videoWidth && v.currentTime > 0.2
            ),
          null,
          { timeout: 24000 }
        );
      }
      await p.waitForTimeout(5000);
      p.off('response', count);
      const sample = await p.evaluate(() => {
        const videos = [...document.querySelectorAll('video')];
        const active = videos.find((v) => !v.paused && v.videoWidth);
        return {
          elements: document.querySelectorAll('*').length,
          videos: videos.length,
          resolution: active ? [active.videoWidth, active.videoHeight] : null,
          independent: document.contentType === 'text/plain' && !!document.querySelector('#bl-home.bl-live')
        };
      });
      assert.equal(sample.independent, lean);
      if (page === 'room') assert.ok(sample.resolution, 'Playback stopped before sample');
      else if (lean) assert.equal(sample.videos, 0);
      if (lean) assert.equal(scripts, 0);
      const row = {
        page,
        lean,
        ...sample,
        scripts,
        scriptMs: Math.round(((await scriptTime()) - before) * 1000)
      };
      console.log(JSON.stringify(row));
      results.push(row);
      if (process.env.REPORT) fs.writeFileSync(process.env.REPORT, JSON.stringify(results, null, 2));
      await p.close();
    }
  } finally {
    await ctx.close();
  }
}
(async () => {
  for (const lean of [true, false, false, true]) await measure(lean);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
