const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      w = ctx.serviceWorkers()[0];
    p.setDefaultTimeout(6000);
    await ctx.setOffline(true);
    await p.route('**/*', (r) => {
      if (r.request().resourceType() === 'document')
        return r.fulfill({
          contentType: 'text/plain; charset=utf-8',
          body: '<!doctype html><html><body></body></html>'
        });
      return r.abort();
    });
    const check = async (selector) => {
      const form = p.locator(selector);
      const box = form.locator('input[type=search]');
      await box.fill('jepa');
      const measure = async (type) =>
        form.evaluate((form, type) => {
          const input = form.querySelector('input'),
            button = form.querySelector('button');
          const active = document.activeElement;
          const a = input.getBoundingClientRect(),
            b = button.getBoundingClientRect();
          const frame = form.getBoundingClientRect();
          const css = getComputedStyle(active);
          const icon = getComputedStyle(button, '::before');
          const container = getComputedStyle(form);
          const color = document.createElement('span');
          color.style.color = 'var(--bl-signal)';
          form.append(color);
          const focused = container.borderColor === getComputedStyle(color).color;
          color.remove();
          return (
            active === form.querySelector(type) &&
            active.matches(':focus-visible') &&
            (type === 'input' ? css.outlineStyle === 'none' : parseFloat(css.outlineWidth) >= 2) &&
            focused &&
            getComputedStyle(input).backgroundColor === 'rgba(0, 0, 0, 0)' &&
            icon.borderRadius === '50%' &&
            button.getAttribute('aria-label') &&
            a.right < b.left &&
            a.top === b.top &&
            a.height === b.height &&
            frame.height === 40 &&
            a.left > frame.left &&
            b.right < frame.right &&
            frame.left >= 0 &&
            frame.right <= innerWidth
          );
        }, type);
      assert.ok(await measure('input'), `${selector} input`);
      await box.press('Tab');
      assert.ok(await measure('button'), `${selector} button`);
      await p.keyboard.press('Shift+Tab');
      await p.keyboard.press('Escape');
      assert.equal(await box.inputValue(), '');
      await box.fill('守护解放西 jepa '.repeat(14));
      await box.press('End');
      assert.ok(await measure('input'));
    };
    for (const fixed of [false, true]) {
      await w.evaluate((fixed) => chrome.storage.local.set({ fixed }), fixed);
      await p.goto('https://search.bilibili.com/all?keyword=jepa');
      for (const theme of ['day', 'night', 'gray']) {
        await p.selectOption('#bl-theme', theme);
        await p.waitForSelector(`html[data-bl-theme=${theme}]`, { state: 'attached' });
        for (const width of [1440, 1024, 540, 390, 320]) {
          await p.setViewportSize({ width, height: 820 });
          await check('#bl-home header form');
        }
      }
      const input = p.locator('#bl-home header input');
      await input.fill('jepa');
      await Promise.all([
        p.waitForURL('**/all?keyword=jepa2'),
        input.fill('jepa2').then(() => input.press('Enter'))
      ]);
      await input.fill('jepa');
      await Promise.all([
        p.waitForURL('**/all?keyword=jepa'),
        p.locator('#bl-home header form button').click()
      ]);
      await p.goto('https://www.bilibili.com/history');
      await check('#bl-home .history-filter');
      await p.goto('https://www.bilibili.com/');
      await check('#bl-home header form');
      console.log({ fixed }, 'Header, search, history, focus, clearing, Enter and submit passed');
    }
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
