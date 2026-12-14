const assert = require('node:assert/strict');
const start = require('./start.cjs');
const path = require('node:path');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      w = ctx.serviceWorkers()[0];
    const errors = [];
    const client = await ctx.newCDPSession(p),
      audioNodes = [];
    client.on('WebAudio.audioNodeCreated', (e) => audioNodes.push(e.node.nodeType));
    await client.send('WebAudio.enable');
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(16000);
    const out = process.env.REPORT ? path.dirname(process.env.REPORT) : '.work';
    const origin = 'https://www.bilibili.com/video/BV1gA1LzxENZ/';
    const responses = [];
    p.on('response', (r) => {
      const u = new URL(r.url());
      if (u.pathname.endsWith('.m4s') && r.request().resourceType() === 'xhr')
        responses.push([u.host, r.status()]);
    });
    await w.evaluate(() => chrome.storage.local.set({ cdn: 'ali' }));
    await p.addInitScript(() => {
      window.framesSeen = [];
      let last = '';
      const record = () => {
        const bar = document.querySelector('#biliMainHeader .bili-header__bar');
        if (bar) {
          const text = bar.innerText.replace(/\s+/g, ' ');
          if (text !== last) framesSeen.push([Math.round(performance.now()), (last = text)]);
        }
        if (performance.now() < 10000) requestAnimationFrame(record);
      };
      requestAnimationFrame(record);
    });
    await p.goto(origin, { waitUntil: 'domcontentloaded', timeout: 26000 });
    await p.waitForFunction(() => document.querySelector('video')?.currentTime > 0.3);
    await p.waitForSelector('.home-page-panel-entry,.home-page-entry');
    await p.waitForSelector('.bl-more-videos', { state: 'attached' });
    const captured = await p.evaluate(() => framesSeen);
    console.log('Header frames', captured);
    assert.ok(captured.length && captured.every(([, text]) => !/直播|会员购|游戏中心|投稿/.test(text)));
    const cards = p.locator('.rec-list > .video-page-card-small:visible');
    assert.equal(await cards.count(), 12);
    const first = await cards.first().elementHandle();
    await p.locator('.bl-more-videos').click();
    assert.ok((await cards.count()) > 12);
    assert.ok(await first.evaluate((e) => e === document.querySelector('.rec-list .video-page-card-small')));
    await p.locator('.bl-more-videos').click();
    assert.equal(await cards.count(), 12);
    await p.evaluate(() => {
      scrollTo(0, 0);
      document.activeElement.blur();
    });
    await p.waitForTimeout(550);
    await p.locator('.danmaku-box .bui-collapse-header').first().click();
    await p.waitForSelector('.danmaku-box .dm-info-row');
    console.log('Danmaku rows', await p.locator('.dm-info-row').count());
    await p.locator('.danmaku-box .bui-collapse-header').first().click();
    const media = () =>
      p.evaluate(() => {
        const v = document.querySelector('video');
        return [v.paused, v.playbackRate];
      });
    await p.evaluate(async () => {
      document.activeElement.blur();
      const v = document.querySelector('video');
      v.muted = true;
      await v.play();
      v.playbackRate = 1.2;
    });
    await p.keyboard.down('Space');
    await p.waitForTimeout(460);
    assert.deepEqual(await media(), [false, 2.5]);
    await p.keyboard.up('Space');
    await p.waitForTimeout(180);
    assert.deepEqual(await media(), [false, 1.2]);
    await p.keyboard.press('Space');
    await p.waitForTimeout(150);
    assert.deepEqual(await media(), [true, 1.2]);
    console.log('Hold/release, tap, expand, collapse passed. CDN status', responses.slice(-3));
    await p.mouse.move(380, 320);
    await p.locator('#bl-download > button').hover();
    const quality = p.locator('#bl-download select');
    console.log('Available download qualities', await quality.locator('option').allTextContents());
    assert.ok((await quality.locator('option').count()) > 1);
    await p.mouse.move(320, 335);
    const popup = await ctx.newPage();
    await popup.goto(ctx.popupURL);
    const next = ctx.waitForEvent('page');
    await popup.click('#more');
    const settings = await next;
    settings.setDefaultTimeout(8000);
    await settings.waitForSelector('input[value="ali"]');
    assert.equal(await settings.locator('input[value="ali"]').isChecked(), true);
    await settings.click('[data-view=header]');
    await settings.check('input[name=live]');
    await p.waitForSelector('.left-entry__item > a[href*="//live.bilibili.com"]');
    await settings.locator('input[name=history]').uncheck();
    await p.waitForSelector('.right-entry__item > [data-idx="history"]', { state: 'hidden' });
    await settings.click('#defaults');
    await p.waitForSelector('.right-entry__item > [data-idx="history"]');
    await settings.click('[data-view=sound]');
    await settings.selectOption('#holdRate', '3');
    await settings.selectOption('#preset', { label: '人声' });
    await settings.check('#equalizer');
    await settings.selectOption('#leveling', 'normal');
    await settings.waitForTimeout(200);
    await settings.screenshot({ path: path.join(out, 'sound.png') });
    await p.bringToFront();
    await p.evaluate(async () => {
      document.activeElement.blur();
      await document.querySelector('video').play();
    });
    await p.keyboard.down('Space');
    await p.waitForTimeout(460);
    assert.equal((await media())[1], 3);
    await p.keyboard.up('Space');
    console.log('Web Audio nodes', audioNodes);
    assert.ok(audioNodes.filter((x) => x.includes('BiquadFilter')).length >= 10);
    assert.ok(audioNodes.some((x) => x.includes('DynamicsCompressor')));
    await settings.click('[data-view=routes]');
    await settings.waitForFunction(() => document.querySelector('#player').value !== '');
    await settings.click('#test');
    await settings.waitForFunction(
      () => /测速完成|未取得|连接已断开|当前没有/.test(document.querySelector('#summary').textContent),
      null,
      { timeout: 125000 }
    );
    const summary = await settings.locator('#summary').innerText();
    const rates = await settings.locator('.rate').allTextContents();
    console.log('CDN', summary, rates);
    assert.match(summary, /测速完成/);
    assert.notEqual(rates[1], '无匹配源', 'player-supplied primary track must reach the probe');
    assert.ok(rates.some((x) => x.includes('MB/s')));
    await settings.screenshot({ path: path.join(out, 'sources.png'), fullPage: true });
    await settings.setViewportSize({ width: 360, height: 760 });
    assert.ok(await settings.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.bringToFront();
    const firstURL = p.url();
    const arrival = await p.evaluate(() => performance.timeOrigin);
    const anchor = p.locator('.rec-list .video-page-card-small a').first();
    await anchor.hover();
    const time = Date.now();
    await anchor.click();
    await p.waitForFunction(
      (url) =>
        location.href !== url &&
        document.querySelector('video')?.currentTime > 0.05 &&
        document.querySelector('video')?.currentTime < 4,
      firstURL
    );
    assert.equal(await p.evaluate(() => performance.timeOrigin), arrival);
    console.log('Native recommendation click to playback (ms)', Date.now() - time);
    await p.waitForTimeout(1700);
    assert.equal(await cards.count(), 12);
    assert.equal(await p.locator('.bl-more-videos').count(), 1);
    console.log('page errors', errors);
    assert.ok(!errors.some((x) => /appendChild|blSources|blFilters/.test(x)));
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
