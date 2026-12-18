// Replay the site's public preview locally. A late response must never add
// another episode's comments, replace a native thread or trigger pagination.
const assert = require('node:assert/strict');
const start = require('./start.cjs');
const main = 'https://api.bilibili.com/x/v2/reply/wbi/main';
const tag = 'bili-comment-thread-renderer';
const row = (id, oid = '71') => ({ oid, rpid_str: String(id), content: { message: '测试' } });
const batch = (replies, end = true) => ({ code: 0, data: { cursor: { is_end: end }, replies } });

(async () => {
  const ctx = await start();
  try {
    const page = ctx.pages()[0];
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await ctx.setOffline(true);
    let issued = 0;
    const responses = new Map();
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (route.request().resourceType() === 'document')
        return route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<!doctype html><div id="commentapp"><bili-comments></bili-comments></div>'
        });
      if (url.origin + url.pathname !== main) return route.abort();
      issued++;
      const payload = await responses.get(url.searchParams.get('case'));
      return route.fulfill({ json: payload, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.goto('https://www.bilibili.com/video/BV0000000000/');
    await page.waitForSelector('html[data-bl-video]', { state: 'attached' });
    await page.evaluate(
      ({ tag, sample }) => {
        const host = document.querySelector('bili-comments');
        customElements.define('bili-comments', class extends HTMLElement {});
        const root = host.attachShadow({ mode: 'open' });
        root.innerHTML =
          '<div id="contents"><div id="feed"></div><div id="limit-mask"><span id="limit-mask-tip">登录后查看评论</span></div></div><div id="end">没有更多评论</div>';
        host.type = 1;
        host.oid = sample.oid;
        host.mode = 3;
        host.controllers = [];
        host.addController = (controller) => host.controllers.push(controller);
        host.update = () => host.controllers.forEach((controller) => controller.hostUpdated());
        const native = document.createElement(tag);
        native.data = sample;
        native.oid = sample.oid;
        host.native = root.querySelector('#feed').appendChild(native);
      },
      { tag, sample: row(1) }
    );
    let requested = 0;
    const load = (body, oid = '71') => {
      const key = String(++requested);
      responses.set(key, body);
      return page.evaluate(async (url) => {
        const response = await fetch(url);
        const data = await response.json();
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return data;
      }, `${main}?oid=${oid}&case=${key}`);
    };
    const update = (props) =>
      page.locator('bili-comments').evaluate((host, props) => {
        Object.assign(host, props);
        host.update();
      }, props);
    const expect = async (...ids) => {
      assert.deepEqual(
        await page.locator('bili-comments').evaluate((host) => {
          const feed = host.shadowRoot.querySelector('#feed');
          return {
            native: feed.firstElementChild === host.native,
            extra: [...feed.querySelectorAll('[data-bl-guest-reply]')].map((e) => e.data.rpid_str)
          };
        }),
        { native: true, extra: ids.map(String) }
      );
    };
    const rows = batch([row(1), row(2), row(2), row(3, '72'), row(-4), { oid: '71' }]);
    assert.deepEqual(await load(rows), rows);
    await expect(2);
    await update({ mode: 2 });
    await expect();
    await update({ mode: 3 });
    await expect(2);
    await update({ oid: '72' });
    await expect();
    await update({ oid: '71' });
    await load(batch([row(1), row(3)], false));
    await expect();
    await load(batch([row(4), row(5)]));
    await expect();
    let release;
    const held = new Promise((resolve) => (release = resolve));
    const pending = page.waitForRequest((r) => r.url().startsWith(main));
    const old = load(held);
    await pending;
    await load(batch([row(1), row(6)]));
    release(batch([row(1), row(7)]));
    await old;
    await expect(6);
    await page.locator('bili-comments').evaluate((host) => {
      const added = document.createElement(host.native.localName);
      added.data = { rpid_str: '6' };
      host.shadowRoot.querySelector('#feed').append(added);
      host.update();
    });
    await expect();
    await load(batch([row(1), row(8)]));
    await expect(8);
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.set({ enabled: false }));
    await page.waitForSelector('html[data-bl-video]', { state: 'detached' });
    await expect();
    await load(rows);
    await expect();
    assert.equal(issued, requested);
    assert.deepEqual(errors, []);
    console.log('Duplicate, invalid, mismatched, late, replaced, sorted and disabled preview checks passed');
  } finally {
    await ctx.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
