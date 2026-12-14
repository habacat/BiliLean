// Opening the native home popover inserts links to the same destinations
// that are removed from the top-level navigation. Exercise the real mount.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(13000);
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    const bar = p.locator('.bili-header__bar').first();
    const home = bar.locator('.home-page-panel-entry,.home-page-entry').first();
    const link = home.locator(':scope > a').first();
    await link.waitFor();
    const shot = async (label) => {
      const dir = process.env.REPORT ? path.dirname(process.env.REPORT) : '.work';
      await p.screenshot({
        path: path.join(dir, 'home-' + label + '.png'),
        clip: { x: 0, y: 0, width: Math.min(520, p.viewportSize().width), height: 68 }
      });
    };
    const check = async (stage) => {
      const state = await bar.evaluate((el) => {
        const box = (target) => {
          const r = target.getBoundingClientRect();
          return [r.left, r.right, r.width];
        };
        const main = el.querySelector('.home-page-panel-entry,.home-page-entry');
        const trigger = main.querySelector(':scope > a');
        const other = [...el.querySelectorAll('.left-entry__item > a')].filter(
          (a) => a.offsetWidth && a !== trigger
        );
        const r = trigger.getBoundingClientRect();
        return {
          home: box(trigger),
          logo: box(trigger.querySelector('.big-logo__logo,.big-logo,svg')),
          target: trigger.href,
          hit: trigger.contains(document.elementFromPoint(r.left + 8, r.top + r.height / 2)),
          others: other.map((a) => new URL(a.href).pathname),
          search: box(el.querySelector('#nav-searchform')),
          input: box(el.querySelector('.nav-search-input')),
          right: box(el.querySelector('.right-entry'))
        };
      });
      const width = p.viewportSize().width;
      console.log(stage, width, state.home, state.others, state.input[2]);
      assert.equal(state.target, 'https://www.bilibili.com/');
      assert.ok(state.home[2] > 0 && state.logo[2] > 0 && state.hit, stage);
      assert.deepEqual(state.others, width <= 680 ? [] : ['/anime/']);
      assert.ok(
        state.home[1] <= state.search[0] && state.search[1] <= state.right[0] && state.right[1] <= width + 1,
        stage
      );
      assert.ok(state.input[2] > 12 && state.input[1] <= state.search[1], stage);
      return state.home;
    };
    const initial = await check('before');
    for (let i = 0; i < 2; i++) {
      await link.hover();
      await home.locator('.v-popover a[href*="//live.bilibili.com"]').first().waitFor({ state: 'attached' });
      assert.deepEqual(await check('open'), initial);
      await p.mouse.move(880, 180);
      await home.locator('.v-popover').first().waitFor({ state: 'hidden' });
      assert.deepEqual(await check('closed'), initial);
    }
    await shot('closed');
    for (const width of [1100, 800, 681, 680, 541, 540, 520, 480, 461, 460, 400, 360, 1440]) {
      await p.setViewportSize({ width, height: 840 });
      await p.waitForTimeout(180);
      await check('resized');
      if ([520, 360].includes(width)) await shot(width);
    }
    await link.click({ trial: true });
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
