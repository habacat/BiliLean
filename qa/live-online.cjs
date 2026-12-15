// Guest profile, real DNR responses and native HLS. Never log a media URL.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const out = path.dirname(process.env.REPORT || '.work/report.json');
const home = 'https://live.bilibili.com/';
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      popup = await ctx.newPage();
    p.setDefaultTimeout(16000);
    await popup.goto(ctx.popupURL);
    await popup.waitForSelector('#live:enabled');
    assert.ok(await popup.isChecked('#live'));
    assert.ok(await popup.isChecked('#livePlayer'));
    assert.ok(!(await popup.isChecked('#fixed')));
    await p.bringToFront();
    const scripts = [],
      writes = [],
      errors = [];
    let independent = true;
    p.on('request', (req) => {
      if (!independent) return;
      if (req.resourceType() === 'script') scripts.push(new URL(req.url()).hostname);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method());
    });
    p.on('pageerror', (e) => {
      if (independent) errors.push(e.name);
    });
    async function visit(url) {
      const response = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      assert.ok(response.ok(), 'Main document ' + response.status());
      await p.waitForSelector('html[data-bl-fixed][data-bl-ready] #bl-home.bl-live');
      assert.equal(await p.evaluate(() => document.contentType), 'text/plain');
      assert.equal(await p.locator('pre,script,iframe').count(), 0);
    }
    async function directory(name) {
      await p.waitForSelector('main article h3');
      await p.waitForSelector('.live-areas a:nth-child(2)');
      assert.equal(await p.locator('video,audio').count(), 0);
      const urls = await p.locator('main article > a').evaluateAll((a) => a.map((el) => el.href));
      assert.ok(urls.length > 0 && urls.every((s) => /^https:\/\/live\.bilibili\.com\/\d+$/.test(s)));
      assert.equal(urls.length, new Set(urls).size);
      await p.waitForFunction(() =>
        [...document.querySelectorAll('main img')].some((img) => img.naturalWidth > 0)
      );
      console.log(name, urls.length, 'cards', await p.locator('*').count(), 'elements');
      await p.screenshot({ path: path.join(out, name + '.png') });
      return urls;
    }
    await visit(home);
    const featured = await directory('live-home');
    const category = await p.locator('.live-areas a').nth(1).getAttribute('href');
    await visit(category);
    const rooms = await directory('live-area');
    await p.waitForSelector('.live-areas a[aria-current]');
    // A recommendation can end or become subscriber-only between requests.
    let played = false;
    for (const url of [...new Set([rooms[0], featured[0], rooms[1]].filter(Boolean))]) {
      await visit(url);
      try {
        await p.waitForFunction(
          () => {
            const v = document.querySelector('video');
            return v?.videoWidth > 0 && v.currentTime > 0.3 && !v.paused;
          },
          null,
          { timeout: 16000 }
        );
        played = true;
        break;
      } catch {
        console.log('Unavailable sample', await p.locator('.live-state').innerText());
      }
    }
    assert.ok(played, 'No recommended room delivered a playable HLS stream');
    const video = p.locator('video');
    const size = await video.evaluate((v) => [v.videoWidth, v.videoHeight]);
    await p.waitForSelector('.live-meta span:last-child');
    const box = await p.locator('.live-stage').boundingBox();
    assert.ok(Math.abs(box.x * 2 + box.width - 1440) < 2);
    console.log('Native HLS', size, 'stage', box.width, box.height, 'elements', await p.locator('*').count());
    await p.screenshot({ path: path.join(out, 'live-playing.png') });
    await p.keyboard.press('Space');
    await p.waitForFunction(() => document.querySelector('video').paused);
    await p.keyboard.press('Space');
    await p.waitForFunction(() => !document.querySelector('video').paused);
    await p.keyboard.press('f');
    await p.waitForSelector('.live-stage:fullscreen');
    await p.keyboard.press('f');
    await p.waitForFunction(() => !document.fullscreenElement);
    const quality = p.locator('.live-controls select');
    if (await quality.isVisible()) {
      const other = await quality.evaluate((s) => Array.from(s.options).find((o) => !o.selected)?.value);
      if (other) {
        await Promise.all([
          p.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/getRoomPlayInfo')),
          quality.selectOption(other)
        ]);
        await p.waitForFunction(() => {
          const v = document.querySelector('video');
          return (
            !document.querySelector('.live-controls select').disabled &&
            !v.paused &&
            v.readyState >= 2 &&
            v.currentTime > 0.2
          );
        });
        console.log('Quality request completed, actual quality', await quality.inputValue());
      }
    }
    const chat = await p.locator('.live-top > a').getAttribute('href');
    const original = await p.locator('nav a:last-child').getAttribute('href');
    await p.setViewportSize({ width: 390, height: 820 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: path.join(out, 'live-narrow.png') });
    assert.deepEqual({ scripts, writes, errors }, { scripts: [], writes: [], errors: [] });
    console.log('Independent pages requested no site scripts or writes');
    independent = false;
    await p.setViewportSize({ width: 1440, height: 900 });
    for (const url of [chat, original]) {
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      assert.equal(await p.evaluate(() => document.contentType), 'text/html');
      assert.equal(await p.locator('#bl-home').count(), 0);
      if (url === chat) {
        await p.waitForSelector('#bl-live-tools, iframe[src*="passport"], .geetest_captcha, #player-ctnr', {
          state: 'attached'
        });
        if (await p.locator('.live-room-app #player-ctnr > #head-info-vm').count()) {
          await p.waitForSelector('#bl-live-tools');
          await p.waitForTimeout(2200);
          assert.equal(
            await p
              .locator('#gift-control-vm:visible,#rank-list-vm:visible,.side-bar-popup-cntr:visible')
              .count(),
            0
          );
          const login = await p.locator('#right-part:visible').first().boundingBox({ timeout: 5000 });
          assert.ok(login && login.x + login.width <= 1441);
          console.log('Interactive room header, login bounds and promotion slots checked');
        } else console.log('Special room or site verification, native response only');
        await p.screenshot({ path: path.join(out, 'live-interactive.png') });
      } else {
        assert.equal(await p.locator('html[data-bl-theme],#bl-live-tools').count(), 0);
      }
    }
    console.log('Interactive and original routes returned HTML');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
