// A document with a parser-blocking analytics script, then immediate and late
// reports. Route every external request to a fixture, never to a real account.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const page = ctx.pages()[0];
    const address = 'https://www.bilibili.com/video/BV0000000000/';
    const sdk = 'https://s1.hdslb.com/bfs/seed/log/report/log-reporter.js';
    const hits = [],
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.initial = [
        console.error,
        console.warn,
        window.fetch,
        navigator.sendBeacon,
        XMLHttpRequest.prototype.open
      ];
    });
    await page.route('**/*', (r) => {
      const req = r.request(),
        url = req.url();
      if (url === address)
        return r.fulfill({
          contentType: 'text/html',
          body: `<!doctype html>
      <script src="${sdk}?v=1" crossorigin></script>
      <script>
        window.early = typeof ReporterPb;
        navigator.sendBeacon('//data.bilibili.com/log/web?first');
      </script><script src="${sdk}.extra"></script>`
        });
      if (url.startsWith('chrome-extension:')) return r.continue();
      const u = new URL(url);
      hits.push(u.host + u.pathname + u.search);
      return r.fulfill({
        status: 200,
        headers: { 'Access-Control-Allow-Origin': '*' },
        contentType: req.resourceType() === 'script' ? 'text/javascript' : 'application/json',
        body:
          req.resourceType() === 'script'
            ? 'window.fetchedScripts=(window.fetchedScripts||0)+1'
            : '{"real":true}'
      });
    });
    const panel = await ctx.newPage();
    await panel.goto(ctx.popupURL);
    await panel.waitForSelector('#enabled:enabled');
    const toggle = async (key) => {
      await panel.locator('#' + key).click();
      await panel.waitForSelector('#enabled:enabled');
    };
    const visit = async () => {
      hits.length = 0;
      await page.goto(address);
      await page.waitForSelector('html[data-bl-ready]', { state: 'attached' });
      return page.evaluate(() => [window.early, window.fetchedScripts]);
    };
    assert.deepEqual(await visit(), ['function', 1]);
    const data = await page.evaluate(async () => {
      const log = 'https://data.bilibili.com/log/';
      const x = new XMLHttpRequest();
      function xhr(url, method = 'GET') {
        return new Promise((resolve, reject) => {
          x.open(method, url);
          x.responseType = 'json';
          x.onload = () => resolve([x.status, x.response]);
          x.onerror = () => reject(Error('xhr error'));
          x.send(method === 'POST' ? 'fixture' : null);
        });
      }
      const a = await xhr('//data.bilibili.com/log/web?example');
      const b = await xhr(log + 'pbweb/realtime?web', 'POST');
      const c = await xhr(log + 'web-more');
      const f = await fetch(new Request('https://data.bilibili.com/v2/log/web', { method: 'POST' }));
      const g = await fetch(new URL(log + 'pbweb/unrealtime?web'));
      const abort = new AbortController();
      abort.abort();
      const reason = await fetch(log + 'web', { signal: abort.signal }).catch((e) => e.name);
      for (const url of [
        log + 'web/extra',
        'https://data.bilibili.com.example.org/log/web',
        'https://api.bilibili.com/x/click-interface/web/heartbeat',
        'https://api.bilibili.com/x/internal/gaia-gateway/ExClimbWuzhi',
        'https://api.bilibili.com/x/v2/reply/wbi/main',
        'https://api.bilibili.com/x/web-interface/history/cursor',
        'https://api.bilibili.com/x/player/wbi/playurl'
      ]) {
        if (!(await (await fetch(url)).json()).real) throw Error('unexpected intercept: ' + url);
      }
      return [
        a,
        b,
        c,
        f.status,
        g.status,
        reason,
        initial[0] === console.error && initial[1] === console.warn
      ];
    });
    assert.deepEqual(data, [[200, {}], [200, {}], [200, { real: true }], 204, 204, 'AbortError', true]);
    assert.deepEqual(hits.filter((h) => h.startsWith('data.bilibili.com/')).sort(), [
      'data.bilibili.com/log/web-more',
      'data.bilibili.com/log/web/extra'
    ]);
    const restored = () =>
      page.waitForFunction(
        () =>
          window.fetch === initial[2] &&
          navigator.sendBeacon === initial[3] &&
          XMLHttpRequest.prototype.open === initial[4],
        null,
        { timeout: 4000 }
      );
    await toggle('reduceReports');
    await restored();
    assert.deepEqual(await visit(), ['undefined', 2]);
    await restored();
    await page.waitForTimeout(180);
    assert.ok(hits.includes('data.bilibili.com/log/web?first'));
    await toggle('reduceReports');
    assert.deepEqual(await visit(), ['function', 1]);
    await toggle('enabled');
    await restored();
    assert.deepEqual(await visit(), ['undefined', 2]);
    await restored();
    assert.deepEqual(errors, []);
    console.log(
      'First inline beacon, XHR reuse, fetch/abort, lookalikes, business APIs, both toggles passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
