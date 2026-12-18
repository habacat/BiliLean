const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const page = ctx.pages()[0];
    const worker = ctx.serviceWorkers()[0];
    page.setDefaultTimeout(13000);
    for (const fixed of [false, true]) {
      await worker.evaluate((fixed) => chrome.storage.local.set({ fixed }), fixed);
      await page.goto('https://www.bilibili.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      const input = page.locator('#bl-home header input');
      await page.waitForSelector('main article');
      const results = page.waitForResponse((r) => new URL(r.url()).pathname === '/x/web-interface/suggest');
      await input.fill('守护解放');
      const response = await results;
      const headers = await response.request().allHeaders();
      assert.equal(response.status(), 200);
      assert.ok(!headers.cookie && !headers.referer);
      const options = page.locator('.bl-suggestions [role=option]');
      await options.first().waitFor();
      const names = await options.allTextContents();
      const pos = names.indexOf('守护解放西');
      assert.ok(pos >= 0 && names.length <= 10);
      console.log({ fixed, suggestions: names.length, position: pos + 1 });
      if (fixed) await options.nth(pos).click();
      else {
        for (let i = 0; i <= pos; i++) await input.press('ArrowDown');
        await input.press('Enter');
      }
      await page.waitForURL(
        (u) =>
          u.hostname === 'search.bilibili.com' &&
          u.pathname === '/all' &&
          u.searchParams.get('keyword') === '守护解放西'
      );
      await page.locator('.show-item a[href*="/bangumi/play/ss287467"]').first().waitFor();
      assert.equal(await input.inputValue(), '守护解放西');
      assert.ok(await page.locator('.bl-suggestions').isHidden());
    }
    console.log('Both home modes opened official results from live suggestions');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
