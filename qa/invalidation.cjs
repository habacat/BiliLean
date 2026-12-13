const start = require('./start.cjs'),
  assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(16000);
    const c = await ctx.newCDPSession(p);
    const exceptions = [];
    c.on('Runtime.exceptionThrown', (e) => {
      const d = e.exceptionDetails;
      exceptions.push([d.url, d.exception?.description || d.text].join(' ').slice(0, 250));
    });
    c.on('Log.entryAdded', (e) => {
      if (e.entry.level === 'error' && e.entry.text.includes('Extension context invalidated'))
        exceptions.push(e.entry.text);
    });
    await c.send('Runtime.enable');
    await c.send('Log.enable');
    await p.goto('https://www.bilibili.com/video/BV1gBtC65EK2/?t=540&', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await p.waitForSelector('.up-info__detail .up-name');
    await p.waitForSelector('html[data-bl-video]', { state: 'attached' });
    await p.waitForTimeout(1200);
    const name = p.locator('.up-info__detail .up-name').first();
    const trigger = async () => {
      await name.evaluate((n) =>
        n.dispatchEvent(
          new CustomEvent('bl-author-reply', { bubbles: true, detail: Math.floor(Date.now() / 1000) })
        )
      );
      await p.keyboard.press('v');
      await p.waitForTimeout(340);
    };
    const panel = await ctx.newPage();
    await panel.goto(ctx.popupURL);
    await panel.waitForSelector('#enabled:enabled');
    await p.bringToFront();
    await trigger();
    console.log('before reload', p.url(), await p.title());
    const old = ctx.serviceWorkers()[0];
    const closed = old.waitForEvent('close', { timeout: 9000 });
    await panel.evaluate(() => {
      setTimeout(() => chrome.runtime.reload(), 50);
    });
    await closed;
    console.log('old worker closed, exercising original tab');
    for (let i = 0; i < 3; i++) await trigger();
    const relevant = exceptions.filter((s) =>
      /Extension context invalidated|chrome-extension:.*(?:player|comments|content|settings)\.js/.test(s)
    );
    console.log('uncaught extension errors', relevant);
    assert.equal(relevant.length, 0);
    if (process.argv[2] === 'chrome') {
      const client = await ctx.browser().newBrowserCDPSession();
      const list = (await client.send('Extensions.getExtensions')).extensions;
      console.log(
        'after chrome.runtime.reload()',
        list.map((x) => [x.name, x.enabled])
      );
      if (!list.some((x) => x.enabled)) {
        // Chrome can disable CDP-loaded unpacked extensions on runtime.reload.
        // Re-register only our isolated QA instance from a clean copy.
        const path = require('node:path'),
          fs = require('node:fs');
        const isolated = path.resolve(process.env.EXT_DIR);
        const id = new URL(ctx.extensionURL).hostname;
        assert.ok(isolated.startsWith(path.resolve('.work') + path.sep));
        const tmp = fs.mkdtempSync(path.join(path.dirname(isolated), 'reload-'));
        fs.cpSync(isolated, tmp, { recursive: true, filter: (src) => path.basename(src) !== '_metadata' });
        const { id: next } = await client.send('Extensions.loadUnpacked', { path: tmp });
        assert.ok(
          next !== id &&
            (await client.send('Extensions.getExtensions')).extensions.some((x) => x.id === next && x.enabled)
        );
        console.log('fresh unpacked copy in isolated Chrome profile');
      }
    }
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForSelector('html[data-bl-video]', { state: 'attached', timeout: 13000 });
    await p.waitForSelector('.up-info-container');
    console.log('new extension instance active after refresh');
  } finally {
    await ctx.close();
  }
})();
