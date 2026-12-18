const start = require('./start.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const ctx = await start();
  try {
    const worker = ctx.serviceWorkers()[0];
    const p = ctx.pages()[0];
    p.setDefaultTimeout(13500);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    // Observe the worker's outbound options without changing server responses.
    await worker.evaluate(() => {
      const request = globalThis.fetch;
      globalThis.qaSegments = [];
      globalThis.fetch = async function (url, init) {
        if (!String(url).startsWith('https://bsb.prts.cc/')) return request(url, init);
        const record = { url: String(url), credentials: init.credentials, referrer: init.referrerPolicy };
        qaSegments.push(record);
        try {
          const response = await request(url, init);
          record.status = response.status;
          return response;
        } catch (error) {
          record.failure = error.name;
          throw error;
        }
      };
    });
    const visit = async () => {
      await p.goto('https://www.bilibili.com/video/BV1mguiz9EzU/', {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      await p.waitForFunction(() => document.querySelector('.bpx-player-video-wrap video')?.readyState >= 2);
      await p.waitForTimeout(2500);
      await require('./guest.cjs')(p);
    };
    await visit();
    const requests = () => worker.evaluate(() => globalThis.qaSegments);
    // Do not assume the API has replied by the time playback is ready.
    const deadline = Date.now() + 7000;
    let actual = await requests();
    while (!actual[0]?.status && !actual[0]?.failure && Date.now() < deadline) {
      await p.waitForTimeout(100);
      actual = await requests();
    }
    console.log('anonymous lookup', actual);
    assert.deepEqual(actual, [
      {
        url: 'https://bsb.prts.cc/api/skipSegments/7740',
        credentials: 'omit',
        referrer: 'no-referrer',
        status: 200
      }
    ]);
    const v = p.locator('.bpx-player-video-wrap video').first();
    const marker = '.bl-segment-track [data-category="sponsor"]';
    const track = p.locator('.bpx-player-progress-area .bpx-player-progress-schedule').first();
    const edge = p.locator('.bpx-player-shadow-progress-area .bpx-player-progress-schedule').first();
    const area = p.locator('.bpx-player-video-area').first();
    const b = await area.boundingBox();
    const out = path.dirname(process.env.REPORT || '.work/report.json');
    const move = async (fraction) => {
      await p.mouse.move(b.x + b.width * 0.56, b.y + b.height * fraction);
      await p.waitForTimeout(260);
    };
    const checkBar = async (bar) => {
      const strip = bar.locator(marker).first();
      await strip.waitFor({ state: 'attached' });
      const box = await bar.boundingBox(),
        fill = await strip.boundingBox();
      const duration = await v.evaluate((v) => v.duration);
      assert.ok(Math.abs(fill.x - box.x - (132.757 * box.width) / duration) < 1);
      assert.ok(Math.abs(fill.width - (45.14 * box.width) / duration) < 1);
      assert.equal(await strip.evaluate((el) => getComputedStyle(el).pointerEvents), 'none');
      assert.ok(fill.height >= 2);
      console.log('segment position and size', fill);
    };
    await move(0.5);
    await checkBar(edge);
    await move(0.98);
    await checkBar(track);
    const trial = p.locator('.bpx-player-toast-row:has(.bpx-player-toast-confirm-login)');
    console.log('native HD invitation rows present', await trial.count());
    assert.equal(await trial.locator('.bpx-player-toast-confirm-login:visible').count(), 0);
    assert.ok(await area.locator('.bpx-player-ctrl-quality').first().isVisible());
    await area.screenshot({ path: path.join(out, 'segments-live.png') });
    const box = await track.boundingBox();
    await p.mouse.move(box.x + box.width * 0.22, box.y + 1);
    await p.waitForSelector('.bl-segment-hover');
    assert.match(await p.locator('.bl-segment-hover').textContent(), /口播广告/);
    assert.ok(
      await p.locator('.bl-segment-hover').evaluate((el) => {
        const dot = getComputedStyle(el, '::before');
        return (
          getComputedStyle(el).borderLeftWidth === '0px' &&
          dot.width === dot.height &&
          dot.borderRadius === '50%' &&
          dot.backgroundColor !== 'rgba(0, 0, 0, 0)'
        );
      })
    );
    await area.screenshot({ path: path.join(out, 'segments-hover.png') });
    await move(0.98);
    await area.locator('.bl-segment-open').click();
    await area.locator('.bl-segment-add').click();
    await area.locator('.bl-segment-fields input').last().fill('01:00.000');
    await area.screenshot({ path: path.join(out, 'segments-editor.png') });
    await area.locator('.bl-segment-heading button').click();
    assert.equal((await requests()).length, 1);
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press('f');
    await p.waitForFunction(() => !!document.fullscreenElement);
    await p.waitForTimeout(420);
    await p.mouse.move(620, 460);
    await checkBar(edge);
    await p.mouse.move(630, 886);
    await p.waitForTimeout(250);
    await checkBar(track);
    await p.keyboard.press('f');
    await p.waitForFunction(() => !document.fullscreenElement);
    await p.waitForTimeout(420);
    const playFrom = async (t) =>
      v.evaluate(async (v, t) => {
        v.muted = true;
        v.currentTime = t;
        await v.play();
      }, t);
    const time = () => v.evaluate((v) => v.currentTime);
    await playFrom(131.9);
    await p.waitForSelector('.bl-skip button', { timeout: 7800 });
    console.log('jump', await time(), await p.locator('.bl-skip').textContent());
    assert.ok((await time()) >= 177.8);
    await p.locator('.bl-skip button').click();
    await p.waitForTimeout(1100);
    const restored = await time();
    console.log('undo', restored);
    assert.ok(restored > 131.8 && restored < 143);
    await playFrom(139);
    await p.waitForTimeout(900);
    assert.ok((await time()) < 145);
    assert.equal(await p.locator('.bl-skip').count(), 0);
    await visit();
    assert.equal((await requests()).length, 1);
    await worker.evaluate(() => chrome.storage.local.set({ skipSponsors: false }));
    await p.waitForSelector('.bl-segment-open', { state: 'detached' });
    await playFrom(135);
    await p.waitForTimeout(1100);
    assert.ok((await time()) < 145);
    assert.equal(await p.locator('.bl-skip').count(), 0);
    assert.deepEqual(errors, []);
    console.log('skip, undo, replay, cache, opt-out OK');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
