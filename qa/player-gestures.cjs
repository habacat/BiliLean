// Real media and trusted mouse events, with a controlled native-player event order.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const start = require('./start.cjs');

(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(5000);
    const address = 'https://www.bilibili.com/video/BV0000000000/';
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.set({ skipSponsors: false }));
    await p.route('**/*', (r) =>
      r.request().url() === address
        ? r.fulfill({
            contentType: 'text/html',
            body: `<!doctype html>
        <div class="bpx-player-container"><div class="bpx-player-video-area">
          <div class="bpx-player-video-wrap"><video muted loop width="640" height="360"></video></div>
          <button class="bpx-player-ctrl-full">Full</button>
        </div></div>`
          })
        : r.abort()
    );
    await p.goto(address);
    await p.waitForSelector('html[data-bl-ready]', { state: 'attached' });
    const media = fs.readFileSync('qa/fixtures/black.webm').toString('base64');
    const pausedAtCanPlay = await p.evaluate(async (bytes) => {
      const v = document.querySelector('video');
      document.querySelector('button').onclick = () =>
        document.fullscreenElement
          ? document.exitFullscreen()
          : document.querySelector('.bpx-player-container').requestFullscreen();
      const ready = new Promise((resolve) => (v.oncanplay = () => resolve(v.paused)));
      v.src = 'data:video/webm;base64,' + bytes;
      return ready;
    }, media);
    assert.equal(pausedAtCanPlay, false, 'play requested before first canplay');
    await p.waitForFunction(() => document.querySelector('video').currentTime > 0);
    const video = p.locator('video');
    for (const paused of [false, true]) {
      await video.evaluate(async (v, paused) => {
        if (paused) v.pause();
        else await v.play();
      }, paused);
      await p.waitForTimeout(100);
      await video.evaluate((v) => {
        window.events = [];
        window.gesture = [];
        v.onpointerdown = v.onpointerup = (e) => gesture.push([e.type, Math.round(e.timeStamp), v.paused]);
        v.onplay = v.onpause = (e) => {
          events.push(e.type);
          gesture.push([e.type, Math.round(e.timeStamp), v.paused]);
        };
      });
      for (const full of [true, false]) {
        // Exercise presses on either side of the former 240 ms single-click timer.
        await video.dblclick({ delay: full ? 160 : 255 });
        await p.waitForFunction((expected) => !!document.fullscreenElement === expected, full);
        await p.waitForTimeout(350);
        assert.equal(await video.evaluate((v) => v.paused), paused);
        console.log('mouse sequence', await p.evaluate(() => gesture.splice(0)));
        assert.deepEqual(await p.evaluate(() => events.splice(0)), []);
      }
      for (const event of ['mouseup', 'fullscreenchange']) {
        // A player listener may toggle before click or while changing screen mode.
        await video.evaluate((v, name) => {
          document.addEventListener(name, () => (v.paused ? v.play() : v.pause()), { once: true });
        }, event);
        await video.dblclick({ delay: 30 });
        await p.waitForFunction((expected) => !!document.fullscreenElement === expected, event === 'mouseup');
        await p.waitForTimeout(360);
        assert.equal(await video.evaluate((v) => v.paused), paused, event);
      }
      console.log('Double-click preserved', paused ? 'pause' : 'play', 'on entry and exit');
    }
  } finally {
    await ctx.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
