const start = require('./start.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(15000);
    const w = ctx.serviceWorkers()[0];
    await w.evaluate(async () => {
      globalThis.qaBSBCalls = 0;
      const native = fetch;
      globalThis.fetch = (url, opts) => {
        if (String(url).startsWith('https://bsb.prts.cc/')) qaBSBCalls++;
        return native(url, opts);
      };
      await chrome.storage.local.set({
        episodeCommunity: false,
        segmentRules: { intro: { mode: 'mark' }, outro: { mode: 'mark' } }
      });
    });
    const folder = path.dirname(process.env.REPORT || '.work/report.json');
    await p.goto(ctx.popupURL);
    await p.waitForSelector('#segment-options');
    const row = p.locator('.segment-row');
    console.log(
      'popup',
      await row.evaluate((el) => [
        document.body.scrollHeight,
        el.querySelector('label').innerText,
        el.querySelector('button').innerText
      ])
    );
    await p.locator('body').screenshot({ path: path.join(folder, 'segments-popup.png') });
    await p.goto('https://www.bilibili.com/bangumi/play/ss3389', {
      waitUntil: 'domcontentloaded',
      timeout: 25000
    });
    await p.waitForFunction(
      () =>
        document.querySelector('video')?.readyState >= 2 &&
        document.querySelectorAll('.bl-segment-track i').length === 4
    );
    const area = p.locator('.bpx-player-video-area').first();
    const b = await area.boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height - 11);
    await p.waitForTimeout(270);
    const details = await p.evaluate(() => {
      const v = document.querySelector('video');
      return {
        duration: v.duration,
        markers: Array.from(
          document.querySelectorAll('.bpx-player-progress-area .bl-segment-track i'),
          (e) => [
            e.dataset.category,
            (parseFloat(e.style.left) * v.duration) / 100,
            (parseFloat(e.style.width) * v.duration) / 100
          ]
        )
      };
    });
    console.log('real season', details);
    assert.equal(details.markers.length, 2);
    assert.equal(await p.locator('.bl-trial-locked').count(), 0);
    const firstTitle = await p.locator('.bl-episode-heading h1').innerText();
    assert.ok(Math.abs(details.markers[0][2] - 98) < 0.1 && Math.abs(details.markers[1][1] - 1340) < 0.1);
    const offers = p.locator('.bpx-player-toast-row').filter({ hasText: /登录免费享高清/ });
    console.log('HD login offers present', await offers.count());
    assert.equal(await offers.locator('.bpx-player-toast-confirm:visible').count(), 0);
    await p.locator('.bl-segment-open').click();
    assert.equal(await p.locator('.bl-segment-add').count(), 0);
    await area.screenshot({ path: path.join(folder, 'segments-episode-live.png') });
    await p.locator('.bl-segment-heading button').click();
    await p.locator('.bpx-player-ctrl-next').first().click({ force: true });
    await p.waitForFunction(
      () =>
        location.pathname.endsWith('/ep247645') &&
        document.querySelector('video')?.readyState >= 2 &&
        document.querySelector('video')?.duration < 400
    );
    await p.waitForTimeout(500);
    await p.waitForSelector('.bl-trial-label', { state: 'attached' });
    const detail = await p.evaluate(() => [
      location.pathname,
      document.querySelector('video').duration,
      document.querySelectorAll('.bl-segment-track i').length
    ]);
    console.log('limited preview', detail);
    const next = await p
      .locator('.bl-segment-track i')
      .evaluateAll((els) =>
        els.map((el) => [el.dataset.category, parseFloat(el.style.left), parseFloat(el.style.width)])
      );
    assert.equal(next.length, 2);
    assert.equal(await p.locator('.bl-trial-locked').count(), 2);
    assert.notEqual(await p.locator('.bl-episode-heading h1').innerText(), firstTitle);
    assert.ok(next.every(([type, start, width]) => type === 'intro' && (start + width) * 14.72 < detail[1]));
    assert.equal(await p.locator('.bl-segment-add').count(), 0);
    assert.equal(await w.evaluate(() => qaBSBCalls), 0);
    console.log('No community traffic after opt-out. Preview uses only its own in-range markers', next);
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
