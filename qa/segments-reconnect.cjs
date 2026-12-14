// Stop the real extension worker during a pending lookup. Serve only a local
// media fixture and keep the restarted worker offline.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const start = require('./start.cjs');

async function check(mode) {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      popup = await ctx.newPage();
    const worker = ctx.serviceWorkers()[0],
      workerURL = worker.url();
    await popup.goto(ctx.popupURL);
    await p.bringToFront();
    const dev = await ctx.newCDPSession(popup);
    let version,
      starts = 0,
      stops = 0;
    dev.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
      for (const v of versions) {
        if (v.scriptURL !== workerURL) continue;
        if (v.runningStatus === 'running') {
          if (!version) starts++;
          version = v.versionId;
        } else if (v.runningStatus === 'stopped') {
          stops++;
          version = null;
        }
      }
    });
    await dev.send('ServiceWorker.enable');
    const client = await ctx.newCDPSession(p);
    const issues = [];
    client.on('Runtime.consoleAPICalled', ({ args }) => {
      if (args[0]?.value === '轻映') issues.push(args[1]?.description || args[1]?.value);
    });
    client.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) =>
      issues.push(d.exception?.description || d.text)
    );
    await client.send('Runtime.enable');
    const bvid = 'BV1mguiz9EzU';
    const url = 'https://www.bilibili.com/video/' + bvid + '/';
    const state = { bvid, cid: 101, videoData: { bvid, cid: 101 } };
    const source = fs.readFileSync('qa/fixtures/black.webm').toString('base64');
    await p.route('**/*', (r) =>
      r.request().url() === url
        ? r.fulfill({
            contentType: 'text/html',
            body:
              '<!doctype html><script>window.__INITIAL_STATE__=' +
              JSON.stringify(state) +
              '</script><div id="bilibili-player"><video muted autoplay loop src="data:video/webm;base64,' +
              source +
              '"></video></div>'
          })
        : r.abort()
    );
    await ctx.setOffline(true);
    const wait = async (predicate) => {
      for (let n = 0; n < 120; n++) {
        if (await predicate()) return;
        await p.waitForTimeout(40);
      }
      throw Error('Timed out waiting for worker or lookup');
    };
    await worker.evaluate(() => {
      globalThis.qaPending = false;
      globalThis.fetch = async (url) => {
        if (!String(url).startsWith('https://bsb.prts.cc/')) throw Error('Unexpected fetch');
        globalThis.qaPending = true;
        return new Promise(() => {});
      };
    });
    await p.goto(url);
    await wait(() => worker.evaluate(() => globalThis.qaPending));
    const before = starts;
    if (mode === 'changed part') await p.evaluate(() => history.pushState({}, '', '?p=2'));
    if (mode === 'disabled') await popup.evaluate(() => chrome.storage.local.set({ skipSponsors: false }));
    assert.ok(version);
    await dev.send('ServiceWorker.stopWorker', { versionId: version });
    await wait(() => stops > 0);
    if (mode === 'current') await wait(() => starts > before);
    await p.waitForTimeout(750);
    assert.deepEqual(issues, []);
    assert.equal(starts - before, mode === 'current' ? 1 : 0);
    assert.ok(await p.locator('video').evaluate((v) => !v.paused && v.currentTime > 0));
    assert.equal(await p.locator('.bl-skip').count(), 0);
    console.log(mode, 'worker restarts', starts - before, 'no warnings, playback continued');
  } finally {
    await ctx.close();
  }
}
(async () => {
  for (const mode of ['current', 'changed part', 'disabled']) await check(mode);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
