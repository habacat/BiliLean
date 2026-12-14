const start = require('./start.cjs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const page = ctx.pages()[0],
      w = ctx.serviceWorkers()[0];
    const origin = 'https://www.bilibili.com';
    const path = '/upgcxcode/01/02/3/3-1-30080.m4s?encoding=a%2Fb%3D&test=1&test=2';
    const base = 'https://upos-sz-mirrorcos.bilivideo.com' + path;
    const alternate = 'https://upos-sz-mirrorali.bilivideo.com' + path;
    const external = 'https://other.invalid' + path;
    const requests = [];
    await w.evaluate(() => chrome.storage.local.set({ cdn: 'ali' }));
    await page.addInitScript(() => {
      window.firstOpen = XMLHttpRequest.prototype.open;
      window.beforeReports = window.fetch;
    });
    await page.route('**/*', (r) => {
      const u = r.request().url();
      if (r.request().isNavigationRequest())
        return r.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><div id="bilibili-player"><video></video></div>'
        });
      if (!u.includes('.m4s')) return r.abort();
      requests.push(u);
      return r.fulfill({
        headers: { 'access-control-allow-origin': origin },
        status: u === alternate ? 403 : 206,
        body: 'mock'
      });
    });
    await page.goto(origin + '/video/BV0000000000/');
    await page.waitForSelector('html[data-bl-ready]', { state: 'attached' });
    const status = await page.evaluate(
      async ([base, external]) => {
        window.__playinfo__ = { data: { dash: { video: [{ id: 80, baseUrl: base }] } } };
        const xhr = new XMLHttpRequest();
        const get = (url) =>
          new Promise((resolve) => {
            xhr.open('GET', url);
            xhr.onloadend = () => resolve(xhr.status);
            xhr.send();
          });
        return [await get(base), await get(base), await get(external)];
      },
      [base, external]
    );
    assert.deepEqual(status, [403, 206, 206]);
    assert.deepEqual(requests, [alternate, base, external]);
    // Menu opens must not materialize or hand out signed media URLs.
    const metadata = await page.evaluate(() => {
      function read(detail) {
        let data;
        document.addEventListener('bl-tracks', (e) => (data = JSON.parse(e.detail)), { once: true });
        document.dispatchEvent(new CustomEvent('bl-track-request', { detail }));
        return data;
      }
      const menu = read('menu'),
        download = read(80),
        test = read('speed');
      window.cdnOpen = XMLHttpRequest.prototype.open;
      return [
        menu.qualities[0][0],
        !!menu.video,
        !!menu.samples,
        !!download.video,
        !!download.samples,
        test.samples.length
      ];
    });
    assert.deepEqual(metadata, [80, false, false, true, false, 21]);
    await w.evaluate(() => chrome.storage.local.set({ reduceReports: false }));
    await page.waitForFunction(() => window.fetch === window.beforeReports);
    assert.ok(await page.evaluate(() => XMLHttpRequest.prototype.open === window.cdnOpen));
    await w.evaluate(() => chrome.storage.local.set({ enabled: false }));
    await page.waitForFunction(() => XMLHttpRequest.prototype.open === window.firstOpen, null, {
      timeout: 4000
    });
    console.log('Track allowlist, exact encoded query, HTTP failure fallback, XHR reuse and cleanup passed');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
