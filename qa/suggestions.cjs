// Exercise the shared search control with a delayed service and a local page.
const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  let release;
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(5500);
    const worker = ctx.serviceWorkers()[0];
    const home = 'https://www.bilibili.com/';
    const endpoint = 'https://api.bilibili.com/x/web-interface/suggest';
    const hold = new Promise((resolve) => (release = resolve));
    const terms = [],
      errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await ctx.setOffline(true);
    await p.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.resourceType() === 'document')
        return route.fulfill({
          contentType: 'text/plain; charset=utf-8',
          body: '<html><body><a href="/video/BV1234567890/" title="演示视频">演示视频</a></body></html>'
        });
      if (url.origin + url.pathname !== endpoint) return route.abort();
      const term = url.searchParams.get('term');
      terms.push(term);
      assert.equal(req.method(), 'GET');
      assert.deepEqual([...url.searchParams.keys()].sort(), ['highlight', 'term']);
      const headers = await req.allHeaders();
      assert.ok(!headers.cookie && !headers.referer);
      if (term === '延迟') await hold;
      if (term === '故障') return route.abort();
      const tag = [
        { value: ' ' + term + '西 ', name: '<img src="bad">', url: 'https://example.invalid/' },
        { value: term + '西' },
        { value: term + '广告', is_ad: true },
        null,
        { value: 'x'.repeat(121) },
        { value: term + ' & +#?' },
        ...Array.from({ length: 15 }, (_, i) => ({ value: term + i }))
      ];
      await route
        .fulfill({
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: { code: 0, data: { code: 0, result: { tag } } }
        })
        .catch(() => {});
    });
    await p.goto(home);
    const field = p.locator('#bl-home header input');
    const list = p.locator('.bl-suggestions');
    const options = list.locator('[role=option]');
    await field.focus();
    await p.waitForTimeout(230);
    assert.deepEqual(terms, []);
    await field.evaluate((el) => {
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      el.value = 'shou';
      el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
      el.form.requestSubmit();
    });
    await p.waitForTimeout(250);
    assert.equal(p.url(), home);
    assert.deepEqual(terms, []);
    await field.evaluate((el) => {
      el.value = '守护解放';
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    await list.waitFor();
    assert.deepEqual(terms, ['守护解放']);
    assert.equal(await options.count(), 10);
    assert.equal(await options.first().innerText(), '守护解放西');
    assert.equal(await options.nth(1).innerText(), '守护解放 & +#?');
    assert.equal(await list.locator('img,a,script').count(), 0);
    for (const [width, height] of [
      [1440, 900],
      [520, 650],
      [390, 640],
      [320, 400]
    ]) {
      await p.setViewportSize({ width, height });
      await field.press('ArrowUp');
      const selected = list.locator('[aria-selected=true]');
      assert.equal(await selected.getAttribute('id'), await field.getAttribute('aria-activedescendant'));
      assert.deepEqual(
        await selected.evaluate((el) => {
          const style = getComputedStyle(el);
          return [
            style.boxShadow,
            style.borderLeftWidth,
            style.backgroundColor !== getComputedStyle(el.parentElement).backgroundColor
          ];
        }),
        ['none', '0px', true]
      );
      const frame = await p.locator('header .bl-search').boundingBox();
      const b = await list.boundingBox();
      assert.ok(Math.abs(b.width - frame.width) < 1 && Math.abs(b.x - frame.x) < 1);
      assert.ok(
        b.y >= frame.y + frame.height && b.y + b.height <= height && b.x >= 0 && b.x + b.width <= width
      );
      assert.equal(await p.evaluate(() => scrollY), 0);
      await field.press('ArrowDown');
      await field.press('ArrowUp');
      assert.equal(await selected.innerText(), '守护解放7');
      await field.press('ArrowDown');
      await field.press('Escape');
      assert.ok(await list.isHidden());
      assert.equal(await field.inputValue(), '守护解放');
      await field.click();
      await list.waitFor();
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await field.press('Tab');
    assert.ok(await list.isHidden());
    const slow = p.waitForRequest((r) => r.url().startsWith(endpoint));
    await field.fill('延迟');
    await slow;
    await field.fill('新');
    await field.fill('更新');
    await list.waitFor();
    release();
    await p.waitForTimeout(260);
    assert.equal(await options.first().innerText(), '更新西');
    assert.equal(terms.includes('新'), false);
    await p.locator('header nav').getByText('热门', { exact: true }).hover();
    await p.locator('#bl-preview').waitFor();
    assert.ok(await list.isHidden());
    await field.fill('输入');
    await list.waitFor();
    assert.ok(await p.locator('#bl-preview').isHidden());
    await field.fill('');
    assert.ok(await list.isHidden());
    await field.fill('禁用前');
    await list.waitFor();
    const settings = await ctx.newPage();
    await settings.goto(ctx.extensionURL + 'ui/settings/settings.html');
    await settings.click('[data-view=header]');
    const toggle = settings.locator('#searchSuggestions');
    assert.ok(await toggle.isChecked());
    await toggle.uncheck();
    await p.bringToFront();
    await list.waitFor({ state: 'hidden' });
    const n = terms.length;
    await field.fill('禁用后');
    await p.waitForTimeout(260);
    assert.equal(terms.length, n);
    await toggle.check();
    await p.bringToFront();
    await field.fill('符号');
    await list.waitFor();
    await field.press('ArrowDown');
    await field.press('ArrowDown');
    await field.press('Enter');
    await p.waitForURL(
      (u) => u.hostname === 'search.bilibili.com' && u.searchParams.get('keyword') === '符号 & +#?'
    );
    await field.fill('点击');
    await options.first().locator('mark').click();
    await p.waitForURL((u) => u.searchParams.get('keyword') === '点击西');
    const failed = p.waitForEvent('requestfailed', (r) => r.url().startsWith(endpoint));
    await field.fill('故障');
    await failed;
    await field.press('Enter');
    await p.waitForURL((u) => u.searchParams.get('keyword') === '故障');
    await p.goto(home + 'history');
    const before = terms.length;
    await p.locator('.history-filter input').fill('历史内搜索');
    await p.waitForTimeout(280);
    assert.equal(terms.length, before);
    const prefs = await worker.evaluate(() => chrome.storage.local.get(null));
    assert.doesNotMatch(JSON.stringify(prefs), /符号|守护解放|禁用后|历史内搜索/);
    assert.deepEqual(errors, []);
    console.log(
      'IME, debounce, bounds, keyboard, click, delayed replies, opt-out, history and failed service passed'
    );
  } finally {
    release?.();
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
