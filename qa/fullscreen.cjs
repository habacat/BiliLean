const assert = require('node:assert/strict');
const path = require('node:path');
const start = require('./start.cjs');

(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(18000);
    const out = process.env.REPORT ? path.dirname(process.env.REPORT) : '.work';
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await p.waitForFunction(
      () =>
        document.querySelector('video')?.currentTime > 0.25 &&
        document.querySelector('.bpx-player-pbp svg path')
    );
    await require('./guest.cjs')(p);
    const widget = p.locator('#bl-download');
    const area = p.locator('.bpx-player-video-area').first();
    const move = async () => {
      const b = await area.boundingBox();
      await p.mouse.move(b.x + b.width * 0.43, b.y + b.height * 0.4);
    };
    const cursor = () =>
      p.evaluate(
        () => getComputedStyle(document.elementFromPoint(window.lastPoint.x, window.lastPoint.y)).cursor
      );
    await p.evaluate(() => {
      window.addEventListener(
        'pointermove',
        (e) => {
          window.lastPoint = { x: e.clientX, y: e.clientY, t: performance.now() };
        },
        { capture: true }
      );
    });
    async function idle(x, y) {
      // Start sampling in the same pointer event. Browser automation round
      // trips and an external 420 ms sleep can outlast the 600 ms deadline.
      await p.evaluate(() => {
        window.idleProbe = new Promise((resolve) => {
          const timeout = setTimeout(() => resolve({ visibleUntil: -1, elapsed: -1 }), 4000);
          window.addEventListener(
            'pointermove',
            () => {
              const point = window.lastPoint;
              let visibleUntil = -1;
              const frame = () => {
                const ms = performance.now() - point.t;
                const el = document.elementFromPoint(point.x, point.y);
                const hidden = el && getComputedStyle(el).cursor === 'none';
                if (hidden || ms >= 1100 || !el) {
                  clearTimeout(timeout);
                  resolve({ visibleUntil, elapsed: hidden ? ms : -1 });
                  return;
                }
                visibleUntil = ms;
                requestAnimationFrame(frame);
              };
              requestAnimationFrame(frame);
            },
            { capture: true, once: true }
          );
        });
      });
      await p.mouse.move(x, y);
      assert.equal(await widget.isVisible(), false);
      const { visibleUntil, elapsed } = await p.evaluate(() => window.idleProbe);
      console.log('cursor last visible and idle ms', Math.round(visibleUntil), Math.round(elapsed));
      assert.ok(visibleUntil >= 420, 'cursor hidden too early');
      assert.ok(elapsed >= 585 && elapsed < 850);
      assert.equal(await widget.isVisible(), false);
    }
    async function checkStrip(label) {
      const info = await p.evaluate(() => {
        const svg = document.querySelector('.bpx-player-pbp > svg');
        const r = svg.getBoundingClientRect();
        const progress = document.querySelector('.bpx-player-shadow-progress-area').getBoundingClientRect();
        return {
          w: innerWidth,
          h: innerHeight,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          bottom: r.bottom,
          progress: progress.top,
          visible: svg.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        };
      });
      console.log(label, info);
      assert.ok(info.visible && info.y >= 0 && info.bottom <= info.h);
      assert.ok(Math.abs(info.bottom - info.progress) < 0.6 && Math.abs(info.progress - info.h + 2) < 0.6);
      assert.ok(Math.abs(info.height - Math.max(20, Math.min(28, info.h * 0.025))) < 0.1);
      assert.ok(Math.abs(info.x) < 0.6 && Math.abs(info.width - info.w) < 0.6);
      await p.screenshot({
        path: path.join(out, 'heat-' + label + '.png'),
        clip: { x: 0, y: info.h - 56, width: info.w, height: 56 }
      });
    }
    await move();
    await widget.waitFor();
    await p.keyboard.press('f');
    await p.waitForFunction(() => !!document.fullscreenElement);
    await idle(620, 330);
    await checkStrip('full');
    await widget.evaluate((el) => el.setAttribute('data-busy', ''));
    await p.mouse.move(650, 340);
    assert.equal(await widget.isVisible(), false);
    await widget.evaluate((el) => el.removeAttribute('data-busy'));
    await p
      .locator('video')
      .first()
      .evaluate((v) => v.pause());
    await idle(680, 380);
    // Moving again shortly before the deadline must start a fresh interval.
    await p.mouse.move(600, 332);
    await p.waitForTimeout(375);
    await idle(602, 332);
    await idle(710, 885);
    await p.mouse.move(810, 420);
    assert.notEqual(await cursor(), 'none');
    for (const [width, height] of [
      [1920, 1080],
      [1365, 767],
      [1536, 864]
    ]) {
      await p.setViewportSize({ width, height });
      await move();
      await p.waitForTimeout(260);
      await checkStrip(String(width));
    }
    // Exercise a positioned control entity whose bottom is below the viewport.
    await p
      .locator('.bpx-player-control-entity')
      .first()
      .evaluate((e) => {
        e.style.setProperty('position', 'relative', 'important');
        e.style.setProperty('top', '12px', 'important');
      });
    await checkStrip('shifted');
    await p
      .locator('.bpx-player-control-entity')
      .first()
      .evaluate((e) => {
        e.style.removeProperty('position');
        e.style.removeProperty('top');
      });
    await p.keyboard.press('f');
    await p.waitForFunction(() => !document.fullscreenElement);
    await move();
    await widget.waitFor();
    assert.notEqual(await cursor(), 'none');
    const web = p.locator('.bpx-player-ctrl-web').first();
    await web.evaluate((b) => b.click());
    await p.waitForSelector('.bpx-player-container[data-screen=web]');
    await idle(637, 310);
    await checkStrip('web');
    await web.evaluate((b) => b.click());
    await p.waitForSelector('.bpx-player-container[data-screen=normal]');
    await move();
    await widget.waitFor();
    await p.waitForTimeout(760);
    assert.notEqual(await cursor(), 'none');
    assert.equal(await p.locator('[data-bl-cursor-idle]').count(), 0);
    console.log('Normal player cursor and download restored');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
