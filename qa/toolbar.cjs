// Real toolbar and exact network redirect. Use a local fixture for opt-out
// and rotate several campaign formats in the same slot without reloading.
const assert = require('node:assert/strict');
const path = require('node:path');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      w = ctx.serviceWorkers()[0];
    p.setDefaultTimeout(18000);
    const dest = process.env.REPORT ? path.dirname(process.env.REPORT) : '.work';
    const endpoint = 'https://api.bilibili.com/x/sunflower/artifex/toy/video/toy';
    const c = await ctx.newCDPSession(p);
    const matches = (url) => url.split('?')[0] === endpoint;
    const redirect = Promise.withResolvers();
    let redirected = 0,
      remote = 0,
      badges = 0;
    c.on('Network.requestWillBeSent', ({ request, redirectResponse: r }) => {
      if (
        r?.status === 307 &&
        matches(r.url) &&
        request.url.startsWith(ctx.extensionURL + 'assets/placeholders/empty.json')
      ) {
        redirected++;
        redirect.resolve();
      }
    });
    c.on('Network.responseReceived', ({ response: r }) => {
      if (matches(r.url) && r.status === 200) remote++;
      if (r.url.includes('/webplayer_page/static/toy_long.png')) badges++;
    });
    await c.send('Network.enable');
    const id = process.env.TOOLBAR_BV || 'BV1gA1LzxENZ';
    if (!/^BV\w{10}$/.test(id)) throw Error('Invalid public test ID');
    await p.goto('https://www.bilibili.com/video/' + id + '/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    const toolbar = p.locator('.video-toolbar-container').first();
    await toolbar.waitFor();
    await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    await toolbar.scrollIntoViewIfNeeded();
    await Promise.race([redirect.promise, p.waitForTimeout(12000)]);
    await p.waitForTimeout(350);
    const right = toolbar.locator('.video-toolbar-right');
    const toy = right.locator(
      '.video-custom-interactive-layer-entry:has(.video-custom-interactive-layer-toy-badge):visible'
    );
    assert.equal(await toy.count(), 0);
    const ads = '.left-container > .strip-ad.ad-report,.right-container .video-card-ad-small:has(.ad-report)';
    console.log('Native strip and sidebar ads', await p.locator(ads).count());
    assert.ok(
      await p.locator(ads).evaluateAll((els) => els.every((el) => getComputedStyle(el).display === 'none'))
    );
    console.log('TOY', { redirected, remote, badges });
    assert.ok(redirected > 0);
    assert.equal(remote, 0);
    assert.equal(badges, 0);
    const read = (el) => [
      el.getBoundingClientRect().width,
      ...[...el.querySelectorAll('.video-toolbar-item-icon,.video-toolbar-item-text')]
        .slice(0, 2)
        .map((x) => +getComputedStyle(x).opacity)
    ];
    for (const theme of ['night', 'day', 'gray']) {
      await w.evaluate((theme) => chrome.storage.local.set({ theme }), theme);
      await p.waitForSelector('html[data-bl-theme="' + theme + '"]', { state: 'attached' });
      await p.mouse.move(4, 5);
      await p.waitForTimeout(250);
      await toolbar.screenshot({ path: path.join(dest, 'toolbar-' + theme + '.png') });
      for (const selector of ['.video-complaint', '.video-note']) {
        const e = right.locator(selector).first();
        await e.waitFor();
        const idle = await e.evaluate(read);
        assert.deepEqual(idle.slice(1), [0.76, 0.76]);
        await e.hover();
        await p.waitForTimeout(220);
        const active = await e.evaluate(read);
        assert.deepEqual(active, [idle[0], 1, 1]);
        await p.mouse.move(4, 5);
      }
      assert.ok(await right.locator('.video-tool-more').isVisible());
      console.log(theme, 'text and icon opacity, hover and width passed');
    }
    await p.route('https://www.bilibili.com/video/BV0000000000/', (r) =>
      r.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html>
          <div class="left-container"><div class="strip-ad ad-report"><a class="ad-report-inner">promotion</a></div><div id="commentapp">comments</div></div>
          <div class="right-container"><div class="video-card-ad-small"><div class="ad-report">promotion</div></div><div class="video-pod">episodes</div></div>
          <div class="video-toolbar-container">
            <div class="video-toolbar-left"><button>share</button></div>
            <div class="video-toolbar-right">
              <div class="video-custom-interactive-layer-entry"><span>custom</span></div>
              <button class="toolbar-right-ai">assistant</button>
              <button class="video-complaint">report</button>
              <div class="video-note" tabindex="0">
                <div class="video-note-inner"><span class="video-note-info">notes</span></div>
                <div class="note-container">editor</div>
              </div>
              <div class="video-tool-more"><button class="video-watchlater">later</button></div>
            </div>
          </div>
          <div class="video-custom-interactive-layer-entry">outside toolbar</div>`
      })
    );
    await p.goto('https://www.bilibili.com/video/BV0000000000/');
    await p.waitForSelector('html[data-bl-ads]', { state: 'attached' });
    assert.equal(await p.locator(ads).count(), 2);
    assert.ok(
      await p.locator(ads).evaluateAll((els) => els.every((el) => getComputedStyle(el).display === 'none'))
    );
    const slot = p.locator('.video-toolbar-right > :first-child');
    assert.equal(await slot.isVisible(), false);
    for (const className of [
      'toolbar-right-related-content',
      'toolbar-right-video-note-sidebar',
      'video-toolbar-right-item toolbar-right-spring',
      'new-campaign-without-known-markers'
    ]) {
      await slot.evaluate((el, cls) => {
        const next = document.createElement('a');
        next.className = cls;
        next.textContent = cls;
        el.replaceWith(next);
      }, className);
      assert.equal(await slot.isVisible(), false, className);
    }
    for (const selector of [
      '.video-toolbar-left button',
      '.video-pod',
      '#commentapp',
      '.toolbar-right-ai',
      '.video-complaint',
      '.video-note',
      '.video-watchlater',
      'body > .video-custom-interactive-layer-entry'
    ]) {
      assert.equal(await p.locator(selector).isVisible(), true, selector);
    }
    assert.equal(await p.locator('.note-container').evaluate((e) => getComputedStyle(e).opacity), '1');
    await p.locator('.video-note').focus();
    assert.equal(await p.locator('.video-note-info').evaluate((e) => getComputedStyle(e).opacity), '1');
    await w.evaluate(async () => {
      await blSyncRules({ ...blDefaults, ads: false });
      await chrome.storage.local.set({ ads: false });
    });
    await p.reload();
    await p.waitForSelector('html[data-bl-ready]', { state: 'attached' });
    assert.ok(await p.locator(ads).evaluateAll((els) => els.every((el) => el.offsetWidth > 0)));
    assert.equal(await p.locator('.video-custom-interactive-layer-entry:visible').count(), 2);
    console.log('Rotating campaigns, opt-out, regular controls, notes editor and focus passed');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
