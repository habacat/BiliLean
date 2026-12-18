const start = require('./start.cjs'),
  assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(16000);
    p.on('pageerror', (e) => console.log('web', e.message.slice(0, 130)));
    await require('./avatar-fixture.cjs')(p);
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/?', {
      waitUntil: 'domcontentloaded',
      timeout: 25000
    });
    await p.waitForSelector('.bili-header__bar');
    await p.waitForTimeout(2800);
    const prefix = '.work/' + process.argv[2] + '-134-';
    await p.locator('.history-entry').first().waitFor();
    await require('./guest.cjs')(p);

    const header = await p.locator('.bili-header__bar').first().innerText();
    for (const text of ['大会员', '投稿', '创作中心']) assert.ok(!header.split('\n').includes(text));
    const pop = await ctx.newPage();
    await pop.goto(ctx.popupURL);
    await pop.waitForSelector('#enabled:enabled');
    await p.bringToFront();
    const avatar = p.locator('.bili-header__bar .header-avatar-wrap .header-entry-mini img').first();
    const inspect = async () =>
      avatar.evaluate((el) => {
        const s = getComputedStyle(el),
          r = el.getBoundingClientRect();
        return {
          border: s.borderWidth,
          round: s.borderRadius,
          shadow: s.boxShadow,
          width: r.width,
          height: r.height
        };
      });
    for (const theme of ['night', 'day', 'gray']) {
      await pop.locator('input[value=' + theme + ']').check();
      await p.waitForSelector('html[data-bl-theme=' + theme + ']', { state: 'attached' });
      await p.bringToFront();
      await p.waitForTimeout(380);
      const info = await inspect();
      console.log(theme, info);
      assert.equal(info.border, '0px');
      assert.equal(info.shadow, 'none');
      assert.equal(info.round, '50%');
      assert.equal(info.width, info.height);
      const b = await avatar.boundingBox();
      await p.screenshot({
        path: prefix + 'avatar-' + theme + '.png',
        clip: { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16 }
      });
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await p.waitForTimeout(760);
      await p.screenshot({
        path: prefix + 'hover-' + theme + '.png',
        clip: { x: b.x - 170, y: 0, width: 345, height: 230 }
      });
      await p.locator('.header-avatar-wrap .v-popover-content').first().waitFor({ timeout: 3000 });
      await p.waitForTimeout(420);
      const hover = await p
        .locator('.header-avatar-wrap img:visible')
        .evaluateAll((els) =>
          els.map((e) => [
            e.parentElement.parentElement.className,
            getComputedStyle(e).borderWidth,
            e.getBoundingClientRect().width
          ])
        );
      console.log('hovered', hover);
      assert.ok(hover.length === 1 && hover[0][1] === '0px' && hover[0][2] > info.width);
      const message = p
        .locator('.bili-header__bar .right-entry__item')
        .filter({ has: p.getByText('消息', { exact: true }) })
        .first();
      const msg = await message.boundingBox();
      const portrait = p.locator('.header-avatar-wrap .header-entry-avatar img').first();
      const big = await portrait.boundingBox();
      assert.ok(big.x + big.width <= msg.x + 1, 'portrait overlaps the message control');
      const leave = async () => {
        await p.mouse.move(msg.x + msg.width / 2, msg.y + msg.height / 2);
        await p.waitForTimeout(40);
        assert.equal(await portrait.isVisible(), false, 'lingering portrait');
        assert.equal(await avatar.isVisible(), true);
        assert.ok(
          await message.evaluate((e) => {
            const b = e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
          })
        );
      };
      await leave();
      await p.waitForTimeout(650);
      assert.equal(await portrait.isVisible(), false);
      for (const ms of [15, 110, 350]) {
        await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await p.waitForTimeout(ms);
        await leave();
      }
      await p.mouse.move(25, 280);
      await p.waitForTimeout(650);
      assert.equal(await portrait.isVisible(), false);
      assert.equal((await inspect()).width, info.width);
    }
  } finally {
    await ctx.close();
  }
})();
