const start = require('./start.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(18000);
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await p.waitForFunction(
      () =>
        document.querySelector('video')?.readyState >= 2 &&
        document.querySelector('bili-comments')?.shadowRoot?.querySelector('bili-comment-thread-renderer')
    );
    await p.waitForTimeout(2100);
    await require('./guest.cjs')(p);
    await p.evaluate(async () => {
      const v = document.querySelector('video');
      v.muted = true;
      if (v.paused) await v.play();
    });
    const rows = [];
    for (const k of [1, 2, 3, 4]) {
      await p.waitForTimeout(180);
      const stats = await p.evaluate(async () => {
        const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
        const rAF = () => new Promise(requestAnimationFrame);
        const v = document.querySelector('video'),
          q = v.getVideoPlaybackQuality();
        const one = async (y) => {
          let a = await rAF(),
            last = a,
            gaps = [];
          window.scrollTo({ top: y, behavior: 'instant' });
          while (last - a < 750) {
            const t = await rAF();
            gaps.push(t - last);
            last = t;
          }
          return [
            document.querySelector('.bpx-player-container').dataset.screen,
            Math.round(Math.max(...gaps)),
            gaps.length,
            Math.round(gaps.filter((dt) => dt > 25).reduce((s, d) => s + d - 16.666, 0))
          ];
        };
        const d = await one(1300);
        await sleep(150);
        const u = await one(0);
        return [d, u, v.getVideoPlaybackQuality().droppedVideoFrames - q.droppedVideoFrames];
      });
      console.log(k, JSON.stringify(stats));
      const entry = (values) => ({
        mode: values[0],
        maxMs: values[1],
        frames: values[2],
        longFrameOverrunMs: values[3]
      });
      rows.push({ down: entry(stats[0]), up: entry(stats[1]), dropped: stats[2] });
      fs.writeFileSync(process.env.REPORT || '.work/repeat-mini.json', JSON.stringify(rows, null, 2));
      assert.equal(stats[0][0], 'mini');
      assert.equal(stats[1][0], 'normal');
    }
  } finally {
    await ctx.close();
  }
})();
