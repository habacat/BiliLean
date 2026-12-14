// Exercise a conditional third-party script without running the real SDK,
// calling its service or inventing a device identifier. Use the browser's
// redirect chain to distinguish a local response from a blocked request.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const page = ctx.pages()[0];
    const cdp = await ctx.newCDPSession(page);
    const panel = await ctx.newPage();
    await panel.goto(ctx.popupURL);
    await panel.waitForSelector('#enabled:enabled');
    const url = 'https://www.bilibili.com/video/BV0000000000/';
    const sdk = 'https://s1.hdslb.com/bfs/static/fingerprint/shm/lib/du_web_sdk_3.0.0.js';
    const report = 'https://hdaa.shuzilm.cn/report';
    const failures = [];
    const local = ctx.extensionURL + 'assets/placeholders/empty.js';
    let redirects, downloads, attempts;
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', ({ request, redirectResponse: from }) => {
      if (request.url === local && from?.status === 307 && from.url === sdk + '?v=fixture') redirects++;
    });
    page.on('pageerror', (e) => failures.push(e.message));
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) failures.push(m.text().slice(0, 100));
    });
    await page.route('**/*', (r) => {
      const u = r.request().url();
      if (u.startsWith('chrome-extension:')) return r.continue();
      if (u === url || u === 'https://space.bilibili.com/123/upload/video')
        return r.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><title>Fixture</title>
        <script src="${sdk}?v=fixture"></script>
        <script src="${sdk}.extra"></script>
        <script src="${sdk.replace('3.0.0', '3.0.1')}"></script>
        <script src="${sdk.replace('s1.', 'i1.')}"></script>`
        });
      if (u === report) {
        attempts++;
        return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      if (r.request().resourceType() === 'script') {
        downloads++;
        return r.fulfill({
          contentType: 'text/javascript',
          body:
            u === sdk + '?v=fixture'
              ? `window.sent = fetch('${report}',{method:'POST'});`
              : 'window.unrelated = (window.unrelated || 0) + 1;'
        });
      }
      return r.fulfill({ status: 204 });
    });
    async function visit(address, enabled) {
      redirects = downloads = attempts = 0;
      await page.goto(address);
      await page.evaluate(() => window.sent?.then(() => {}));
      const state = await page.evaluate(() => [window.unrelated, typeof window.du_web_sdk]);
      assert.deepEqual(state, [3, 'undefined']);
      assert.deepEqual([redirects, downloads, attempts], enabled ? [1, 3, 0] : [0, 4, 1]);
      console.log(new URL(address).hostname, { redirects, downloads, attempts });
    }
    const toggle = async (id) => {
      await panel.locator('#' + id).click();
      await panel.waitForSelector('#enabled:enabled');
    };
    await visit(url, true);
    await visit('https://space.bilibili.com/123/upload/video', false);
    await toggle('reduceReports');
    await visit(url, false);
    await toggle('reduceReports');
    await visit(url, true);
    await toggle('enabled');
    await visit(url, false);
    assert.deepEqual(failures, []);
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
