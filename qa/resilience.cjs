const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(7000);
    const issues = [];
    const c = await ctx.newCDPSession(p);
    c.on('Runtime.exceptionThrown', (e) => issues.push(e.exceptionDetails.text));
    await c.send('Runtime.enable');
    const home = 'https://www.bilibili.com/';
    const player = home + 'video/BV0000000000/';
    let html =
      '<html><head><title>保留站点标题</title></head><body><script>window.leaked=1</script>' +
      '<img src="https://example.invalid/test" onerror="window.leaked=1">' +
      '<article class="renamed"><a href="/video/BV1234567890/?p=2&t=30&spm_id_from=test"><h2>新版卡片</h2></a></article>' +
      '<article data-ad><a href="/video/BV4234567890/" title="推广"></a></article>' +
      '<a href="https://example.invalid/video/BV2234567890/" title="错域名"></a></body></html>';
    let leaked = 0,
      original = 0;
    await p.route('https://example.invalid/**', (route) => {
      leaked++;
      return route.abort();
    });
    await p.route(home, (route) => route.fulfill({ contentType: 'text/plain; charset=utf-8', body: html }));
    await p.route(home + '?bl_original=1', (route) => {
      original++;
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<html><body>原版已打开</body></html>'
      });
    });
    await p.route('**/favicon.ico', (route) => route.fulfill({ status: 204 }));
    await p.goto(home);
    await p.waitForSelector('#bl-home article');
    assert.equal(await p.title(), '保留站点标题');
    assert.equal(await p.locator('#bl-home article').count(), 1);
    assert.equal(await p.locator('article h3').textContent(), '新版卡片');
    assert.equal(
      await p.locator('article a').first().getAttribute('href'),
      home + 'video/BV1234567890/?p=2&t=30'
    );
    assert.equal(await p.evaluate(() => window.leaked), undefined);
    assert.equal(leaked, 0);
    console.log('Renamed cards, ad rejection, URL validation and inert HTML passed');
    const api = '**/x/web-interface/wbi/index/top/feed/rcmd**';
    html = '<html><body><section>No recognisable cards</section></body></html>';
    let calls = 0;
    await p.route(api, (route) => {
      calls++;
      return route.fulfill({
        headers: {
          'access-control-allow-origin': home.slice(0, -1),
          'access-control-allow-credentials': 'true'
        },
        json: { code: 0, data: { item: [null, { goto: 'av', title: '备用推荐', bvid: 'BV1234567890' }] } }
      });
    });
    await p.goto(home);
    await p.waitForSelector('main article h3');
    assert.equal(await p.locator('article h3').textContent(), '备用推荐');
    assert.equal(calls, 1);
    await p.unroute(api);
    await p.route(api, (route) => route.fulfill({ status: 503, body: '' }));
    await p.goto(home);
    await p.waitForSelector('main a[href*="bl_original"]');
    assert.equal(await p.locator('.refresh').isEnabled(), true);
    html = 'unexpected response';
    await p.goto(home, { waitUntil: 'commit' });
    await p.waitForURL(home + '?bl_original=1');
    assert.equal(await p.locator('body').innerText(), '原版已打开');
    assert.equal(original, 1);
    console.log('Missing markup, API fallback, retry and one-shot original-page recovery passed');
    await p.route(player, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<html><body><main><video></video></main></body></html>'
      })
    );
    await p.goto(player);
    await p.waitForSelector('html[data-bl-video]', { state: 'attached' });
    const media = require('node:fs').readFileSync('qa/fixtures/black.webm').toString('base64');
    await p.locator('video').evaluate((v, src) => {
      v.muted = true;
      v.src = src;
    }, 'data:video/webm;base64,' + media);
    await p.waitForFunction(() => document.querySelector('video').videoWidth === 640);
    await p.keyboard.press('v');
    assert.equal(await p.locator('video').evaluate((v) => v.playbackRate), 1.1);
    await p.evaluate(() => document.querySelector('main').append(document.createElement('video')));
    await p.keyboard.press('v');
    assert.equal(
      await p
        .locator('video')
        .first()
        .evaluate((v) => v.playbackRate),
      1.1
    );
    console.log('Single identifiable video shortcut and ambiguous-player fallback passed');
    assert.deepEqual(issues, []);
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
