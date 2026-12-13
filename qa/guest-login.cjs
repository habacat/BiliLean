// Use a clean visitor profile. Never type credentials or persist the dialog.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(15000);
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    const avatar = p.locator('.header-avatar-unlogin-inner').first();
    const mask = p.locator('body > .bili-mini-mask');
    const video = p.locator('.bpx-player-video-wrap video').first();
    await avatar.waitFor();
    await avatar.hover();
    await p.waitForTimeout(700);
    assert.equal(await p.locator('.login-panel-popover:visible').count(), 0);
    assert.equal(await mask.count(), 0);
    await video.evaluate((v) => v.pause());
    for (let i = 0; i < 2; i++) {
      await avatar.click();
      await mask.locator('.bili-mini-close-icon').waitFor();
      assert.equal(await mask.getAttribute('data-bl-manual-login'), '');
      await mask.locator('.bili-mini-close-icon').click();
      await mask.waitFor({ state: 'detached' });
      assert.ok(await video.evaluate((v) => v.paused));
      await avatar.evaluate((el) => el.click());
      await p.waitForTimeout(850);
      assert.equal(await mask.count(), 0);
      assert.ok(await video.evaluate((v) => v.paused));
    }
    await p.mouse.move(110, 400);
    await p.mouse.wheel(0, 620);
    await p.waitForFunction(() => scrollY > 100);
    console.log(
      'Visitor hover, trusted avatar, repeat open/close, synthetic clicks, paused video and scrolling OK'
    );
    const fixture = async () =>
      p.evaluate(async () => {
        const panel = document.createElement('div');
        panel.className = 'bili-mini-mask';
        const close = document.createElement('button');
        close.className = 'bili-mini-close-icon';
        close.onclick = () => panel.remove();
        document.body.append(panel);
        await new Promise(requestAnimationFrame);
        panel.append(close);
        await new Promise(requestAnimationFrame);
        const dismissed = !panel.isConnected;
        panel.remove();
        return dismissed;
      });
    assert.equal(await fixture(), true);
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(() => chrome.storage.local.set({ enabled: false }));
    await p.waitForFunction(() => !document.documentElement.dataset.blTheme);
    assert.equal(await fixture(), false);
    console.log('Delayed mount, live disable and native fallback OK');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
