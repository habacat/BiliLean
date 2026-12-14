const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const page = ctx.pages()[0];
    page.setDefaultTimeout(6000);
    await page.route('**/*', (route) =>
      route.request().isNavigationRequest()
        ? route.fulfill({
            contentType: 'text/html; charset=utf-8',
            body: '<!doctype html><style>.mini-header{height:64px}.left-entry,.right-entry{display:flex;list-style:none;gap:8px;margin:0;padding:0}</style><div id="biliMainHeader"><div class="bili-header fixed-header"><div class="bili-header__bar mini-header"><ul class="left-entry"><li><a href="//www.bilibili.com/">首页</a></li><li><a href="//live.bilibili.com/">直播</a></li></ul><div class="center-search-container"></div><ul class="right-entry"><li class="right-entry-item--upload">投稿</li></ul></div></div></div>'
          })
        : route.abort()
    );
    await page.goto('https://www.bilibili.com/video/BV0000000000/');
    await page.waitForSelector('.bl-early-search input');
    assert.equal(await page.locator('#biliMainHeader').innerText(), '首页');
    assert.equal(await page.locator('.bl-early-nav a:visible').count(), 3);
    await page.fill('.bl-early-search input', '正在输入测试');
    await page.evaluate(() => {
      document.querySelector('#biliMainHeader').innerHTML =
        '<div class="bili-header bili-header--mini"><form><input class="nav-search-input"></form></div>';
    });
    await page.waitForSelector('.bl-early-search', { state: 'detached' });
    assert.equal(await page.locator('.nav-search-input').inputValue(), '正在输入测试');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'nav-search-input');
    assert.equal(await page.locator('.bl-early-nav').count(), 0);
    console.log('Initial menu visibility, early search, draft and focus transfer passed');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
