// Navigate via the actual official card. Inspect the native seek schedule and
// a real guest trial without clicking any purchase or membership action.
const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const search = ctx.pages()[0],
      w = ctx.serviceWorkers()[0];
    const set = (values) => w.evaluate((values) => chrome.storage.local.set(values), values);
    await ctx.addInitScript(() => {
      if (!location.pathname.startsWith('/bangumi/play/')) return;
      window.initialFrames = [];
      // Measure in the page. A busy test runner can deliver the second press
      // later than the requested delay, outside the double-click interval.
      window.episodeClicks = [];
      for (const type of ['pointerdown', 'click']) {
        window.addEventListener(
          type,
          (event) => {
            if (event.isTrusted && event.target.closest?.('.bpx-player-video-area'))
              episodeClicks.push({ type, time: event.timeStamp });
          },
          true
        );
      }
      const sample = () => {
        const player = document.querySelector('.plp-player');
        const box = player?.getBoundingClientRect();
        if (box?.width && box.height) {
          const rect = [box.x, box.y, box.width, box.height].map(Math.round);
          if (rect.join() !== initialFrames.at(-1)?.join()) initialFrames.push(rect);
        }
        if (!document.querySelector('[data-bl-allow-wide]') && performance.now() < 20000)
          requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await search.goto('https://search.bilibili.com/all?keyword=守护解放西', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    const card = search.locator('.show-item:has(a[href*="/play/ss287467"])');
    await card.waitFor({ timeout: 13000 });
    const link = card.locator('.show-episode[href*="/play/ep8737067"]').first();
    if (!(await link.count())) await card.locator('.show-more').click();
    const [p] = await Promise.all([ctx.waitForEvent('page'), link.click()]);
    const errors = [];
    p.on('pageerror', (e) => {
      if (/React error #(?:418|423)|chrome-extension:/.test(e.stack || e.message)) errors.push(e.message);
    });
    p.setDefaultTimeout(16500);
    await p.bringToFront();
    await p.waitForFunction(
      () =>
        document.querySelector('video')?.readyState >= 2 &&
        document.querySelector('.bl-trial-boundary') &&
        document.querySelector('.bpx-player-container')?.dataset.screen === 'normal'
    );
    await p.waitForFunction(() =>
      document.querySelector('.bl-episode-heading h1')?.textContent.includes('第5集')
    );
    assert.match(await p.locator('.bl-episode-heading h1').innerText(), /守护解放西/);
    const area = p.locator('.bpx-player-video-area').first();
    const seek = area.locator('.bpx-player-progress-area .bpx-player-progress').first();
    const lock = area.locator('.bl-trial-locked');
    const full = area.locator('.bpx-player-ctrl-full').first();
    const wide = area.locator('.bpx-player-ctrl-wide').first();
    const label = area.locator('.bl-trial-label');
    const dimensions = await p.evaluate(() => {
      const v = document.querySelector('video');
      v.pause();
      v.currentTime = 105;
      const info = window.__playinfo__.result.video_info;
      return {
        trial: v.duration,
        total: info.timelength / 1000,
        preview: info.is_preview,
        display: document.querySelector('.bpx-player-ctrl-time-duration').textContent
      };
    });
    console.log('Episode', p.url(), dimensions);
    assert.ok(dimensions.preview && dimensions.trial > 0 && dimensions.total > dimensions.trial);
    const ratio = dimensions.trial / dimensions.total;
    await p.waitForTimeout(650);
    const reveal = async () => {
      const b = await area.boundingBox();
      await p.mouse.move(b.x + 52, b.y + b.height - (b.width < 550 ? 46 : 13));
      await p.waitForTimeout(320);
    };
    async function testProgress() {
      await reveal();
      await label.waitFor();
      const positions = await lock.evaluateAll((els) =>
        els.map((el) => {
          const b = el.getBoundingClientRect(),
            track = el.parentElement.getBoundingClientRect();
          return [
            b.left - track.left,
            track.width,
            b.right - track.right,
            getComputedStyle(el).backgroundImage,
            getComputedStyle(el).pointerEvents
          ];
        })
      );
      assert.equal(positions.length, 2);
      for (const [start, width, diff, pattern, hit] of positions) {
        assert.ok(width > 0 && Math.abs(start - width * ratio) < 1 && Math.abs(diff) < 1);
        assert.match(pattern, /repeating-linear-gradient/);
        assert.equal(hit, 'none');
      }
      const track = await seek.boundingBox(),
        point = await area.locator('.bl-trial-boundary').boundingBox();
      const center = point.x + point.width / 2 - track.x;
      assert.ok(point.width === point.height && point.width > 0);
      assert.ok(Math.abs(center - ratio * track.width) < 1);
      assert.match(await label.innerText(), /^试看至 /);
      await p.mouse.move(track.x + track.width * 0.64, track.y + 2);
      await p.waitForFunction(() => document.querySelector('.bl-trial-label')?.textContent.includes('后需'));
      console.log('Lock', await label.innerText(), track.width, Math.round(center));
      assert.match(await label.innerText(), /后需大会员/);
      const rect = await label.boundingBox();
      assert.ok(rect.x >= track.x - 1 && rect.x + rect.width <= track.x + track.width + 1);
      await p.mouse.move(track.x + track.width * ratio, track.y + 2);
      const box = await label.boundingBox();
      assert.ok(box.x >= track.x - 1 && box.x + box.width <= track.x + track.width + 1);
      assert.equal(await label.evaluate((e) => getComputedStyle(e).pointerEvents), 'none');
    }
    const b = await area.boundingBox(),
      right = await p.locator('#danmukuBox').boundingBox();
    const frames = await p.evaluate(() => initialFrames);
    console.log('First paint through native controls', frames);
    assert.ok(
      frames.length &&
        frames.every(
          ([x, y, width]) => Math.abs(width - b.width) < 2 && Math.abs(x - b.x) < 2 && Math.abs(y - b.y) < 2
        )
    );
    const extras = {
      episodeRecommendations: '.plp-r > [class*="recommend_wrap__"]',
      episodeShare: '.toolbar-left > #share-container-id',
      episodeChannel: '[class*="mediainfo_mediaToolbar__"] > a[class*="mediainfo_btnHome__"]'
    };
    for (const selector of Object.values(extras)) {
      await p.locator(selector).waitFor({ state: 'attached' });
      assert.equal(await p.locator(selector).isVisible(), false, selector);
    }
    assert.ok(await p.locator('.toolbar-left > .like').isVisible());
    assert.ok(await p.locator('[class*="mediainfo_mediaToolbar__"]').getByText(/追剧/).first().isVisible());
    assert.ok(await p.locator('.plp-r').getByText('花絮集锦').first().isVisible());
    const badges = await p
      .locator('[class*="EpisodeVirtualList_numberBadge__"]')
      .evaluateAll((els) =>
        els.map((e) => [e.textContent, e.getBoundingClientRect().height, getComputedStyle(e).backgroundImage])
      );
    console.log('Episode badges', badges);
    assert.ok(badges.some(([text]) => text === '会员') && badges.some(([text]) => text === '预告'));
    assert.ok(badges.every(([, height, tint]) => height > 0 && height <= 14 && tint.includes('gradient')));
    for (const [key, selector] of Object.entries(extras)) {
      await set({ [key]: true });
      await p.locator(selector).waitFor();
      for (const other of Object.values(extras))
        if (other !== selector) assert.equal(await p.locator(other).isVisible(), false);
      await set({ [key]: false });
      await p.locator(selector).waitFor({ state: 'hidden' });
    }
    console.log('Player and danmaku', b, right);
    assert.ok(Math.abs(b.y - right.y) < 2 && b.x + b.width < right.x && b.width > 900);
    assert.ok(await p.locator('.bl-episode-meta button').isVisible());
    assert.ok(await p.locator('#ogv_weslie_up_info a').first().isVisible());
    assert.ok(await p.locator('.player-left-components > .toolbar').isVisible());
    assert.equal(await p.locator('[data-testid="tryPromptBar-btn-vip"]:visible').count(), 0);
    await testProgress();
    const track = await seek.boundingBox();
    const y = track.y + track.height / 2;
    await p.mouse.move(track.x + track.width * ratio * 0.25, y);
    await p.mouse.down();
    await p.mouse.move(track.x + track.width * ratio * 0.65, y, { steps: 12 });
    await p.mouse.up();
    await p.waitForFunction(
      (t) => Math.abs(document.querySelector('video').currentTime - t) < 6,
      dimensions.trial * 0.65
    );
    console.log(
      'Scrubbed within trial',
      await p
        .locator('video')
        .first()
        .evaluate((v) => {
          v.pause();
          return v.currentTime;
        })
    );
    await reveal();
    await wide.click({ force: true });
    await p.waitForSelector('.bpx-player-container[data-screen=wide]');
    await p.waitForTimeout(380);
    assert.ok((await area.boundingBox()).width > b.width);
    await wide.click({ force: true });
    await p.waitForSelector('.bpx-player-container[data-screen=normal]');
    await p.waitForTimeout(450);
    const playing = area
      .locator('.bpx-player-video-wrap video:not(.bpx-player-seamless-replacement)')
      .first();
    await playing.evaluate(async (v) => {
      v.muted = true;
      await v.play();
      window.transitions = [];
      for (const name of ['pause', 'play']) v.addEventListener(name, () => transitions.push(name));
    });
    for (const [gap, expected] of [
      [350, true],
      [450, false]
    ]) {
      const box = await area.boundingBox();
      const x = box.x + box.width * 0.44,
        y = box.y + box.height * 0.44;
      await p.mouse.move(x, y);
      await p.mouse.down();
      // Account for time spent acknowledging the release before sending
      // the next press. The in-page timestamps below verify the actual gap.
      const nextPress = performance.now() + gap;
      await p.mouse.up();
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, nextPress - performance.now())));
      await p.mouse.down({ clickCount: 2 });
      await p.mouse.up({ clickCount: 2 });
      const observed = await p.evaluate(() => {
        const [first, second] = episodeClicks.slice(-3);
        return {
          gap:
            first?.type === 'click' && second?.type === 'pointerdown'
              ? Math.round(second.time - first.time)
              : null,
          events: transitions.slice()
        };
      });
      console.log('Measured double click', observed);
      assert.ok(observed.gap >= gap - 35 && observed.gap <= 500, 'Unexpected input timing');
      await p.waitForFunction((expected) => !!document.fullscreenElement === expected, expected);
      await p.waitForTimeout(560);
      assert.deepEqual(await p.evaluate(() => transitions), []);
      assert.equal(await playing.evaluate((v) => v.paused), false);
      console.log('Double click gap', gap, 'fullscreen', expected, 'no playback events');
    }
    await playing.evaluate((v) => v.pause());
    await reveal();
    await full.click({ force: true });
    await p.waitForFunction(() => !!document.fullscreenElement);
    await p.waitForTimeout(450);
    await testProgress();
    await p.keyboard.press('f');
    await p.waitForFunction(() => !document.fullscreenElement);
    for (const width of [1920, 1280, 1024, 760, 390, 320]) {
      await p.setViewportSize({ width, height: 900 });
      await p.waitForTimeout(350);
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `overflow at ${width}`
      );
      if (width <= 390) {
        await testProgress();
        assert.ok(await full.isVisible());
      }
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await set({ skipSponsors: false });
    await p.waitForFunction(
      () =>
        !document.querySelector('.bl-segment-track i') &&
        document.querySelectorAll('.bl-trial-locked').length === 2
    );
    await set({ previewRange: false });
    await label.waitFor({ state: 'detached' });
    await set({ previewRange: true });
    await label.waitFor({ state: 'attached' });
    await set({ episodeLayout: false });
    await p.locator('.bl-episode-heading').waitFor({ state: 'detached' });
    assert.equal(await p.locator('[data-bl-grid]').count(), 0);
    await set({ episodeLayout: true });
    await p.locator('.bl-episode-heading').waitFor();
    assert.deepEqual(errors, []);
    console.log(
      'Ordinary layout, native widescreen/fullscreen, narrow screens, independent preview controls passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
