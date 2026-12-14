const start = require('./start.cjs'),
  assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      opt = await ctx.newPage();
    p.setDefaultTimeout(5000);
    await p.route('**/*', (r) =>
      r.request().isNavigationRequest()
        ? r.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><div id="commentapp"><bili-comments></bili-comments></div>'
          })
        : r.abort()
    );
    await p.goto('https://www.bilibili.com/video/BV0000000000/');
    await p.waitForSelector('html[data-bl-ready]', { state: 'attached' });
    await p.evaluate(() => {
      const root = document.querySelector('bili-comments').attachShadow({ mode: 'open' });
      customElements.define('bili-comments', class extends HTMLElement {});
      root.innerHTML = '<div id="feed"></div>';
      const feed = root.firstElementChild;
      for (const [i, msg] of [
        '无商品的讨论',
        'https://gaoneng.bilibili.com/tetris/abc',
        '链接',
        '固定文本',
        'SALE-42'
      ].entries()) {
        const t = document.createElement('bili-comment-thread-renderer');
        t.id = 'thread' + i;
        const c = document.createElement('bili-comment-renderer');
        t.attachShadow({ mode: 'open' }).append(c);
        c.data = {
          content: { message: msg, jump_url: i === 2 ? { url: { extra: { goods_item_id: '736' } } } : {} }
        };
        c.addController = (x) => (c.update = x.hostUpdated);
        c.attachShadow({ mode: 'open' }).innerHTML = '<div id="content">' + msg + '</div>';
        feed.append(t);
        if (!i) {
          const sub = document.createElement('bili-comment-reply-renderer');
          sub.data = { content: { message: 'SALE-89' } };
          sub.id = 'sub';
          sub.attachShadow({ mode: 'open' }).innerHTML = '<div id="content">SALE-89</div>';
          t.shadowRoot.append(sub);
        }
      }
    });
    await p.bringToFront();
    await p.waitForSelector('#thread2[data-bl-filtered]', { state: 'attached' });
    const get = () =>
      p.evaluate(() =>
        [
          ...document
            .querySelector('bili-comments')
            .shadowRoot.querySelectorAll('bili-comment-thread-renderer')
        ].map((t) => getComputedStyle(t).display === 'none')
      );
    assert.deepEqual(await get(), [false, true, true, false, false]);
    await opt.goto(ctx.extensionURL + 'ui/settings/settings.html');
    await opt.click('[data-view=filters]');
    await opt.fill('#commentFilters', '/[/');
    await opt.click('#save');
    assert.match(await opt.innerText('#validation'), /正则/);
    await opt.fill('#commentFilters', '固定文本\n/sale-\\d+/i');
    await opt.click('#save');
    await p.waitForSelector('#thread4[data-bl-filtered]', { state: 'attached' });
    assert.deepEqual(await get(), [false, true, true, true, true]);
    assert.equal(await p.locator('#sub').evaluate((e) => getComputedStyle(e).display), 'none');
    await p.locator('#thread4').evaluate((t) => {
      const c = t.shadowRoot.firstElementChild;
      c.data.content.message = '正常';
      c.update();
    });
    assert.deepEqual(await get(), [false, true, true, true, false]);
    await opt.uncheck('#blockGoodsComments');
    await p.waitForSelector('#thread1:not([data-bl-filtered])', { state: 'attached' });
    assert.deepEqual(await get(), [false, false, false, true, false]);
    await p.goto('https://t.bilibili.com/');
    await p.evaluate(() => {
      document.body.innerHTML =
        '<div class="bili-dyn-list__item">商品使用心得</div><div class="bili-dyn-list__item"><div class="bili-dyn-card-goods">商品</div></div><div class="bili-dyn-list__item">转发</div>';
      document.body.lastElementChild.__vue__ = {
        $props: {
          item: {
            modules: {},
            orig: { modules: { module_dynamic: { additional: { type: 'ADDITIONAL_TYPE_GOODS' } } } }
          }
        }
      };
    });
    await p.bringToFront();
    await p.waitForSelector('[data-bl-post-goods]', { state: 'attached' });
    assert.equal(await p.locator('.bili-dyn-list__item:visible').count(), 1);
    await opt.uncheck('#blockGoodsFeed');
    await p.waitForFunction(() => !document.documentElement.hasAttribute('data-bl-no-goods'));
    assert.equal(await p.locator('.bili-dyn-list__item:visible').count(), 3);
    console.log(
      'Goods URL, product metadata, literal and regex, recycled comments, replies, dynamic reposts, opt-out passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
