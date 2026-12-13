// Test the live v3 header and the browser-policy adapter without hiding any log message.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(18000);
    const c = await ctx.newCDPSession(p);
    const errors = [];
    c.on('Log.entryAdded', ({ entry: e }) => {
      if (e.source === 'violation' || e.text.includes('chrome-extension://')) errors.push(e.text);
    });
    c.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.text));
    c.on('Runtime.consoleAPICalled', (e) => {
      if (['warning', 'error'].includes(e.type))
        errors.push(
          e.args
            .map((a) => a.value ?? a.description)
            .join(' ')
            .slice(0, 155)
        );
    });
    await c.send('Log.enable');
    await c.send('Runtime.enable');
    await p.addInitScript(() => {
      window.qaNative = {
        warn: console.warn,
        error: console.error,
        frame: window.requestAnimationFrame,
        idle: window.requestIdleCallback,
        unload: Object.getOwnPropertyDescriptor(window, 'onunload')?.set
      };
    });
    const video = 'https://www.bilibili.com/video/BV1gA1LzxENZ/';
    await p.goto(video, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(
      () =>
        document.querySelector('.bili-header__bar .nav-search-input') &&
        document.querySelector('video')?.currentTime > 0
    );
    await p.waitForTimeout(1700);
    await require('./guest.cjs')(p);
    await p.waitForFunction(() => performance.now() > 9800);
    const result = await p.evaluate(() => ({
      restored: qaNative.unload === Object.getOwnPropertyDescriptor(window, 'onunload')?.set,
      frameRestored:
        window.requestAnimationFrame === qaNative.frame && window.requestIdleCallback === qaNative.idle,
      nativeConsole: qaNative.warn === console.warn && qaNative.error === console.error,
      headerRestored: !window.BiliHeader?.prototype._initHeaderV3?.toString().includes('enumerable: false'),
      links: document.querySelectorAll('.bili-header__bar a[href]').length
    }));
    console.log(result, 'issues', errors);
    assert.ok(
      result.frameRestored &&
        result.nativeConsole &&
        result.restored &&
        result.headerRestored &&
        result.links > 0
    );
    assert.deepEqual(errors, []);
    const input = p.locator('.bili-header__bar .nav-search-input').first();
    await input.fill('轻映测试');
    const opened = ctx.waitForEvent('page', { timeout: 9500 });
    await input.press('Enter');
    const tab = await opened;
    await tab.waitForURL(
      (u) => u.hostname === 'search.bilibili.com' && u.searchParams.get('keyword') === '轻映测试',
      { waitUntil: 'commit', timeout: 15000 }
    );
    console.log('v3 header submitted the correct search; console and original descriptors intact');
    await tab.close();
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.set({ enabled: false }));
    await p.route('https://www.bilibili.com/video/BV0000000000/', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>test</title>' })
    );
    await p.goto('https://www.bilibili.com/video/BV0000000000/');
    await p.waitForTimeout(400);
    assert.ok(
      await p.evaluate(
        () =>
          qaNative.unload === Object.getOwnPropertyDescriptor(window, 'onunload')?.set &&
          !document.documentElement.hasAttribute('data-bl-theme')
      )
    );
    console.log('disabled: page hooks absent');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
