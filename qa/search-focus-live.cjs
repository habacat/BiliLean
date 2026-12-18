const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(13000);
    for (const url of [
      'www.bilibili.com/video/BV1mguiz9EzU/',
      'www.bilibili.com/bangumi/play/ep8737067',
      'www.bilibili.com/v/popular/all',
      't.bilibili.com/',
      'space.bilibili.com/946974/upload/video',
      'live.bilibili.com/23333830?bl_chat=1'
    ]) {
      await p.goto('https://' + url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      const host = p.locator('#nav-searchform').first();
      const field = host.locator('input').first();
      await field.waitFor();
      await p.waitForTimeout(500);
      const inspect = () =>
        host.evaluate((form) => {
          const root = form.querySelector('.search-bar') || form;
          const field = form.querySelector('input');
          const btn = form.querySelector('.nav-search-btn,.search-btn');
          const input = field.getBoundingClientRect(),
            button = btn.getBoundingClientRect(),
            box = root.getBoundingClientRect();
          const css = getComputedStyle(root);
          return {
            width: box.width,
            height: box.height,
            background: css.backgroundColor,
            radius: css.borderRadius,
            edge: css.borderColor,
            clear: form.querySelector('.nav-search-clean')?.getBoundingClientRect().width,
            overlap: input.right > button.left || button.right > box.right,
            inner: [...root.querySelectorAll('.nav-search-content,input')].map(
              (e) => getComputedStyle(e).backgroundColor
            )
          };
        });
      const before = await inspect();
      await field.click();
      await field.fill('jepa');
      await p.waitForTimeout(400);
      const after = await inspect();
      console.log(url, after);
      assert.ok(after.height === 40 && after.radius === '4px' && after.width === before.width);
      assert.equal(after.background, 'rgb(32, 35, 39)');
      assert.equal(before.background, after.background);
      assert.notEqual(before.edge, after.edge);
      assert.equal(after.overlap, false);
      assert.ok(after.inner.length && after.inner.every((c) => c === 'rgba(0, 0, 0, 0)'));
      assert.ok(after.clear);
      await host.locator('.nav-search-clean').first().click();
      assert.equal(await field.inputValue(), '');
    }
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
