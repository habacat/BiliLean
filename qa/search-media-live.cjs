const start = require('./start.cjs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      w = ctx.serviceWorkers()[0];
    p.setDefaultTimeout(16000);
    const search = async (keyword, fixed) => {
      await w.evaluate((fixed) => chrome.storage.local.set({ fixed }), fixed);
      await p.goto('https://search.bilibili.com/all?keyword=' + encodeURIComponent(keyword), {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      await p.waitForSelector('#bl-home .show-item');
      await p.waitForSelector('main article');
      const titles = await p.locator('.show-info h2 a').allTextContents();
      console.log({ keyword, fixed, titles, videos: await p.locator('main article').count() });
      assert.ok(titles.some((t) => t.includes(keyword)));
      assert.ok(
        await p.evaluate(
          () =>
            !!(
              document
                .querySelector('.show-results')
                .compareDocumentPosition(document.querySelector('main')) & Node.DOCUMENT_POSITION_FOLLOWING
            )
        )
      );
    };
    for (const fixed of [false, true]) {
      await search('守护解放西', fixed);
      const item = p.locator('.show-item').filter({ has: p.locator('a[href*="/play/ss287467"]') });
      assert.equal(await item.count(), 1);
      if (!(await item.locator('.show-episode[href*="/play/ep8737067"]').count()))
        await item.locator('.show-more').click();
      const fifth = item.locator('.show-episode[href*="/play/ep8737067"]').first();
      assert.equal(await fifth.locator('.show-number').innerText(), '5');
      const more = p.locator('.show-all[href*="/pgc?"]').first();
      assert.match(await more.innerText(), /查看全部 \d+ 部相关影视作品/);
      assert.equal(new URL(await more.getAttribute('href')).searchParams.get('keyword'), '守护解放西');
      console.log('Fifth episode', await fifth.getAttribute('href'), await more.innerText());
      await p.setViewportSize({ width: 390, height: 844 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.setViewportSize({ width: 1440, height: 900 });
    }
    await search('名侦探柯南', false);
    assert.equal(await p.locator('.show-results').count(), 2);
    const long = p
      .locator('.show-item')
      .filter({ has: p.locator('.show-more') })
      .first();
    await long.locator('.show-more').click();
    const picker = long.locator('.show-picker select');
    assert.equal(await long.locator('.show-grid a').count(), 50);
    const start = await long.locator('.show-grid a').first().getAttribute('href');
    await picker.selectOption('50');
    assert.notEqual(await long.locator('.show-grid a').first().getAttribute('href'), start);
    console.log('Second page begins at', await long.locator('.show-grid a').first().innerText());
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
