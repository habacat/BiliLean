const start = require('./start.cjs'),
  assert = require('node:assert/strict');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(20000);
    await p.goto('https://www.bilibili.com/video/BV1qW4y1a7fU/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    const list = p.locator('.video-pod__list.multip').first();
    await list.waitFor();
    await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    await p.waitForTimeout(1000);
    const check = async () =>
      list.evaluate((l) => ({
        count: l.children.length,
        h: l.scrollHeight,
        visible: [...l.children].filter((e) =>
          e.firstElementChild.checkVisibility({ contentVisibilityAuto: true })
        ).length,
        row: l.firstElementChild.clientHeight,
        estimate: l.style.getPropertyValue('--bl-part-height'),
        scrollTop: l.parentElement.scrollTop,
        viewport: l.parentElement.clientHeight
      }));
    const before = await check();
    const segmentButton = p.locator('.bl-segment-open');
    const firstButton = await segmentButton.elementHandle();
    console.log('initial', before);
    assert.ok(before.count > 50 && before.visible < before.count);
    await list.evaluate((l) => {
      l.parentElement.scrollTo({ top: l.parentElement.scrollHeight, behavior: 'instant' });
    });
    await p.waitForFunction(
      () => {
        const list = document.querySelector('.video-pod__list.multip'),
          viewport = list.parentElement;
        return (
          viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1 &&
          list.lastElementChild.firstElementChild.checkVisibility({ contentVisibilityAuto: true })
        );
      },
      null,
      { timeout: 5000 }
    );
    const end = await check();
    console.log('end', end);
    assert.ok(Math.abs(before.h - end.h) < 3);
    assert.ok(
      await list.evaluate((l) =>
        l.lastElementChild.firstElementChild.checkVisibility({ contentVisibilityAuto: true })
      )
    );
    await list.evaluate((l) => l.parentElement.scrollTo({ top: 0, behavior: 'instant' }));
    await list.locator(':scope > .video-pod__item').nth(1).click();
    await p.waitForFunction(
      () =>
        new URLSearchParams(location.search).get('p') === '2' &&
        document.querySelector('.video-pod__item:nth-child(2).active') &&
        document.querySelector('video')?.currentTime > 0.2
    );
    await segmentButton.waitFor({ state: 'attached' });
    assert.ok(!(await firstButton.evaluate((el) => el.isConnected)));
    assert.equal(await segmentButton.count(), 1);
    console.log('Native part 2 selection and playback passed');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
