// Real page responses and actual extension rules, guest profile only.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const home = 'https://www.bilibili.com/';
const video = home + 'video/BV1qW4y1a7fU/';
const out = path.dirname(process.env.REPORT || '.work/report.json');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      panel = await ctx.newPage();
    p.setDefaultTimeout(17000);
    await panel.goto(ctx.popupURL);
    await panel.waitForSelector('#enabled:enabled');
    await panel.check('#fixed');
    await panel.waitForSelector('#fixed:enabled');
    await p.bringToFront();
    const scripts = [],
      writes = [],
      errors = [];
    let documents = 0;
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(new URL(r.url()).hostname);
      if (r.resourceType() === 'document') documents++;
      if (!['GET', 'OPTIONS', 'HEAD'].includes(r.method())) writes.push(new URL(r.url()).pathname);
    });
    async function visit(url) {
      const response = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      assert.ok(response.ok(), new URL(url).pathname + ' ' + response.status());
      await p.waitForSelector('html[data-bl-fixed][data-bl-ready] #bl-home header');
      assert.equal(await p.evaluate(() => document.contentType), 'text/plain');
      assert.equal(await p.locator('pre,script').count(), 0);
    }
    const first = () => p.waitForSelector('main article h3');
    await visit(home);
    await first();
    const before = documents;
    await p.click('.refresh');
    await p.waitForSelector('main[aria-busy=false]');
    await p.waitForSelector('.feed-back');
    await p.click('.feed-back');
    assert.equal(documents, before);
    const count = await p.locator('main article').count();
    await p.locator('main article').first().hover();
    await p.locator('main article').first().locator('.mute-creator').click();
    await p.waitForFunction((n) => document.querySelectorAll('main article').length < n, count);
    await p.click('.feed-notice button');
    await p.waitForFunction((n) => document.querySelectorAll('main article').length === n, count);
    await visit('https://search.bilibili.com/video?keyword=%E9%9F%B3%E4%B9%90&order=click&duration=4');
    await first();
    const lengths = await p.locator('main article .duration').allTextContents();
    assert.ok(
      lengths.length > 0 &&
        lengths.every((text) => text.split(':').reduce((n, v) => n * 60 + Number(v), 0) >= 3600)
    );
    console.log('Home, refresh and local undo', count, 'search 60min+', lengths.length);
    await visit(home + 'history');
    await p.waitForSelector('.history-view .status a');
    for (const url of [home + 'list/watchlater', 'https://t.bilibili.com/']) {
      await visit(url);
      await p.waitForSelector('#bl-home > .status a');
      assert.match(await p.innerText('#bl-home > .status'), /登录/);
    }
    await visit(home + 'v/popular/all');
    await first();
    await visit('https://space.bilibili.com/946974/upload/video');
    await first();
    const authors = await p
      .locator('main article .meta a')
      .evaluateAll((a) => a.map((x) => new URL(x.href).pathname));
    assert.ok(authors.length && authors.every((s) => /^\/946974\/?$/.test(s)));
    console.log(
      'Guest history, watch later, dynamic, popular, exact UID uploads',
      authors.length,
      'search fallback',
      await p.locator('.list-note').isVisible()
    );
    await visit(video + '?p=2&t=12');
    await p.waitForFunction(() => document.querySelector('video')?.currentTime > 12.15);
    const duration = await p
      .locator('video')
      .evaluate((v) => [v.videoWidth, v.videoHeight, v.duration, v.currentTime]);
    assert.ok(duration[0] > 0 && duration[3] < 30);
    const parts = p.locator('.fixed-parts a');
    assert.ok((await parts.count()) > 50);
    assert.match(await p.locator('.fixed-parts [aria-current]').innerText(), /^P2\s/);
    assert.equal(await p.locator('.fixed-related article').count(), 12);
    await p.screenshot({ path: path.join(out, 'fixed-live.png') });
    await p.getByRole('button', { name: '开启弹幕' }).click();
    await p.waitForFunction(() =>
      /关闭弹幕|暂无普通弹幕/.test(document.querySelector('.fixed-tools').innerText)
    );
    await p.locator('.fixed-comments').scrollIntoViewIfNeeded();
    await p.waitForSelector('.fixed-comment');
    console.log(
      'Video dimensions, length and position',
      duration,
      'parts',
      await parts.count(),
      'comments',
      await p.locator('.fixed-comment').count()
    );
    await p.keyboard.press('f');
    await p.waitForFunction(() => document.fullscreenElement?.id === 'bilibili-player');
    await p.keyboard.press('f');
    await p.waitForFunction(() => !document.fullscreenElement);
    await parts.nth(2).click();
    await p.waitForURL(/p=3/);
    await p.waitForFunction(() => document.querySelector('video')?.currentTime > 0.15);
    assert.match(await p.locator('.fixed-parts [aria-current]').innerText(), /^P3\s/);
    assert.deepEqual(scripts, []);
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    console.log('Fullscreen, part 3, zero remote scripts and zero writes across', documents, 'documents');
    await p.locator('nav a').last().click();
    await p.waitForSelector('.bpx-player-video-wrap video', { state: 'attached' });
    assert.equal(await p.evaluate(() => document.contentType), 'text/html');
    assert.equal(await p.locator('#bl-home').count(), 0);
    assert.equal(new URL(p.url()).searchParams.get('p'), '3');
    console.log('Original site player returned with part preserved');
  } finally {
    await ctx.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
