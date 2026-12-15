// Compare the two playback modes of one immutable package. Each measurement
// starts in a new guest profile. Never store URLs, user identifiers or media.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function measure(fixed) {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    const panel = await ctx.newPage();
    await panel.goto(ctx.popupURL);
    await panel.waitForSelector('#fixed:enabled');
    await panel.setChecked('#fixed', fixed);
    await panel.waitForSelector('#enabled:enabled');
    await panel.close();
    await p.bringToFront();
    const client = await ctx.newCDPSession(p);
    await client.send('Performance.enable');
    const read = async () => {
      const { metrics } = await client.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'ScriptDuration').value;
    };
    const before = await read();
    let scripts = 0;
    p.on('response', (r) => {
      if (r.ok() && r.request().resourceType() === 'script' && r.url().startsWith('https://')) scripts++;
    });
    const response = await p.goto('https://www.bilibili.com/video/BV1qW4y1a7fU/?p=2', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    assert.equal(response.status(), 200);
    const selector = fixed ? '.fixed-stage video' : '.bpx-player-video-wrap video';
    await p.waitForFunction(
      (s) => {
        const v = document.querySelector(s);
        return v?.currentTime > 0.15 && v.videoWidth && !v.paused;
      },
      selector,
      { timeout: 24000 }
    );
    await p.waitForTimeout(5000);
    const sample = await p.evaluate((s) => {
      const v = document.querySelector(s);
      return {
        fixed: document.documentElement.hasAttribute('data-bl-fixed'),
        elements: document.getElementsByTagName('*').length,
        resolution: [v.videoWidth, v.videoHeight],
        seconds: v.currentTime,
        duration: v.duration,
        frames: v.getVideoPlaybackQuality().totalVideoFrames
      };
    }, selector);
    assert.equal(sample.fixed, fixed);
    assert.ok(sample.seconds > 3 && sample.frames > 0);
    if (fixed) assert.equal(scripts, 0);
    const result = { ...sample, scripts, scriptMs: Math.round(((await read()) - before) * 1000) };
    console.log(JSON.stringify(result));
    return result;
  } finally {
    await ctx.close();
  }
}

(async () => {
  const results = [];
  // Run in opposite orders to reduce first-run bias.
  for (const fixed of [false, true, true, false]) {
    const row = await measure(fixed);
    results.push(row);
    if (process.env.REPORT) fs.writeFileSync(process.env.REPORT, JSON.stringify(results, null, 2));
    assert.ok(Math.abs(row.duration - results[0].duration) <= 1, 'different part or preview');
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
