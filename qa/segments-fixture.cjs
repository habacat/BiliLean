const fs = require('node:fs');
const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const w = ctx.serviceWorkers()[0],
      p = ctx.pages()[0];
    p.setDefaultTimeout(6500);
    const source = fs.readFileSync('qa/fixtures/black.webm').toString('base64');
    const a = 'BV1mguiz9EzU',
      b = 'BV1DhuUzZEq5',
      c = 'BV1gA1LzxENZ';
    const url = (id) => 'https://www.bilibili.com/video/' + id + '/?p=2';
    await w.evaluate(
      ({ a, b }) => {
        const native = globalThis.fetch;
        globalThis.calls = [];
        globalThis.fetch = async (url, opts) => {
          if (!String(url).startsWith('https://bsb.prts.cc/')) return native(url, opts);
          const prefix = url.split('/').pop();
          calls.push(prefix);
          const seg = {
            actionType: 'skip',
            category: 'sponsor',
            cid: '202',
            segment: [1, 9],
            videoDuration: 20
          };
          if (prefix === '7523') throw new Error('offline fixture');
          if (prefix === 'b633') await new Promise((resolve) => setTimeout(resolve, 800));
          return Response.json([
            { videoID: 'BV0123456789', segments: [seg] },
            {
              videoID: prefix === '7740' ? a : b,
              segments: [
                // Earlier parts cannot exhaust this part's 128-row cap.
                ...Array.from({ length: 140 }, (_, i) => ({ ...seg, cid: String(300 + i) })),
                { ...seg, category: 'unknown' },
                { ...seg, actionType: 'full' },
                { ...seg, category: 'intro', actionType: 'mute' },
                { ...seg, category: 'jumpscare', actionType: 'skip' },
                { ...seg, category: 'selfpromo' },
                { ...seg, cid: '101' },
                { ...seg, videoDuration: 30 },
                { ...seg, votes: -1 },
                { ...seg, segment: [0, 20] },
                { ...seg, segment: [-1, 8] },
                { ...seg, segment: [7, 4] },
                { ...seg, segment: [3, 6] },
                { ...seg, segment: [5, 8] }
              ]
            }
          ]);
        };
      },
      { a, b }
    );
    await p.route('https://www.bilibili.com/video/**', (r) => {
      const bvid = new URL(r.request().url()).pathname.split('/')[2];
      const state = {
        cid: 202,
        bvid,
        videoData: {
          bvid,
          pages: [
            { page: 1, cid: 101 },
            { page: 2, cid: 202 }
          ]
        }
      };
      return r.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><html><head><script>window.__INITIAL_STATE__=' +
          JSON.stringify(state) +
          '</script></head><body><div id="bilibili-player"><video muted autoplay src="data:video/webm;base64,' +
          source +
          '"></video></div></body></html>'
      });
    });
    const go = async (id) => {
      await p.goto(url(id));
      await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    };
    const seek = async (t) =>
      p.locator('video').evaluate(async (v, t) => {
        v.currentTime = t;
        await v.play();
      }, t);
    const at = () => p.locator('video').evaluate((v) => v.currentTime);
    await go(a);
    await seek(1.25);
    await p.waitForTimeout(520);
    assert.ok((await at()) < 2.75);
    console.log('wrong BV, P, duration, action, category, votes, bounds rejected');
    await seek(3.4);
    await p.waitForSelector('.bl-skip button');
    assert.ok((await at()) >= 8);
    console.log('overlaps merged');
    await go(b);
    await seek(3.4);
    await p.evaluate(() => history.pushState({}, '', '?p=1'));
    await p.waitForTimeout(1200);
    assert.ok((await at()) < 6);
    assert.equal(await p.locator('.bl-skip').count(), 0);
    console.log('late response discarded after part change');
    await go(c);
    await seek(3.4);
    await p.waitForTimeout(850);
    assert.ok((await at()) < 5.5);
    assert.deepEqual(await w.evaluate(() => calls), ['7740', 'b633', '7523']);
    console.log('service offline, playback continued');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
