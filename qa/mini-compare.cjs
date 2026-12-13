// Isolate the clipping change without modifying native player preferences.
// Each run uses a cold, independent profile. Only the corner radius differs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const start = require('./start.cjs');
async function run(round) {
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
    await p.waitForTimeout(2400);
    await require('./guest.cjs')(p);
    if (round)
      await p.addStyleTag({
        content: '#bilibili-player .bpx-player-container[data-screen="mini"]{border-radius:4px!important}'
      });
    await p.evaluate(async () => {
      const v = document.querySelector('video');
      v.muted = true;
      if (v.paused) await v.play();
    });
    await p.waitForTimeout(1300);
    const result = await p.evaluate(async () => {
      const video = document.querySelector('video'),
        q = video.getVideoPlaybackQuality();
      const tick = () => new Promise(requestAnimationFrame);
      let t = await tick(),
        start = t;
      const gaps = [];
      window.scrollTo({ top: 1300, behavior: 'instant' });
      while (t - start < 1300) {
        const u = await tick();
        gaps.push(u - t);
        t = u;
      }
      const player = document.querySelector('.bpx-player-container');
      return {
        radius: getComputedStyle(player).borderRadius,
        mode: player.dataset.screen,
        dropped: video.getVideoPlaybackQuality().droppedVideoFrames - q.droppedVideoFrames,
        maxMs: Math.round(Math.max(...gaps)),
        frames: gaps.length,
        over50: gaps.filter((t) => t > 50).length
      };
    });
    assert.equal(result.mode, 'mini');
    assert.equal(result.radius, round ? '4px' : '0px');
    return result;
  } finally {
    await ctx.close();
  }
}
(async () => {
  const rows = [];
  for (const round of [false, true, true, false]) {
    rows.push(await run(round));
    console.log(rows.at(-1));
    fs.writeFileSync(process.env.REPORT || '.work/mini-compare.json', JSON.stringify(rows, null, 2));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
