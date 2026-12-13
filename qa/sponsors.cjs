const start = require('./start.cjs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const worker = ctx.serviceWorkers()[0];
    const p = ctx.pages()[0];
    p.setDefaultTimeout(13500);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    // Observe the worker's outbound options without changing server responses.
    await worker.evaluate(() => {
      const request = globalThis.fetch;
      globalThis.qaSegments = [];
      globalThis.fetch = async function (url, init) {
        if (!String(url).startsWith('https://bsb.prts.cc/')) return request(url, init);
        const record = { url: String(url), credentials: init.credentials, referrer: init.referrerPolicy };
        qaSegments.push(record);
        try {
          const response = await request(url, init);
          record.status = response.status;
          return response;
        } catch (error) {
          record.failure = error.name;
          throw error;
        }
      };
    });
    const visit = async () => {
      await p.goto('https://www.bilibili.com/video/BV1mguiz9EzU/', {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      await p.waitForFunction(() => document.querySelector('.bpx-player-video-wrap video')?.readyState >= 2);
      await p.waitForTimeout(2500);
      await require('./guest.cjs')(p);
    };
    await visit();
    const requests = () => worker.evaluate(() => globalThis.qaSegments);
    // Do not assume the API has replied by the time playback is ready.
    const deadline = Date.now() + 7000;
    let actual = await requests();
    while (!actual[0]?.status && !actual[0]?.failure && Date.now() < deadline) {
      await p.waitForTimeout(100);
      actual = await requests();
    }
    console.log('anonymous lookup', actual);
    assert.deepEqual(actual, [
      {
        url: 'https://bsb.prts.cc/api/skipSegments/7740',
        credentials: 'omit',
        referrer: 'no-referrer',
        status: 200
      }
    ]);
    const v = p.locator('.bpx-player-video-wrap video').first();
    const playFrom = async (t) =>
      v.evaluate(async (v, t) => {
        v.muted = true;
        v.currentTime = t;
        await v.play();
      }, t);
    const time = () => v.evaluate((v) => v.currentTime);
    await playFrom(131.9);
    await p.waitForSelector('.bl-skip button', { timeout: 7800 });
    console.log('jump', await time(), await p.locator('.bl-skip').textContent());
    assert.ok((await time()) >= 177.8);
    await p.locator('.bl-skip button').click();
    await p.waitForTimeout(1100);
    const restored = await time();
    console.log('undo', restored);
    assert.ok(restored > 131.8 && restored < 143);
    await playFrom(139);
    await p.waitForTimeout(900);
    assert.ok((await time()) < 145);
    assert.equal(await p.locator('.bl-skip').count(), 0);
    await visit();
    assert.equal((await requests()).length, 1);
    await worker.evaluate(() => chrome.storage.local.set({ skipSponsors: false }));
    await playFrom(135);
    await p.waitForTimeout(1100);
    assert.ok((await time()) < 145);
    assert.equal(await p.locator('.bl-skip').count(), 0);
    assert.deepEqual(errors, []);
    console.log('skip, undo, replay, cache, opt-out OK');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
