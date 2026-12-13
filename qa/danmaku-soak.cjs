// Measure sustained replacement, not just a single batch of animations. Added
// text exists only in this temporary tab. No network writes or player patches.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(23000);
    await p.setViewportSize({ width: 1920, height: 1080 });
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    await p.waitForTimeout(2300);
    assert.equal(await p.locator('.bili-mini-mask').count(), 0);
    const video = p.locator('.bpx-player-video-wrap video').first();
    await video.evaluate(async (v) => {
      v.muted = true;
      await v.play();
    });
    await p.waitForSelector('.bpx-player-row-dm-wrap .bili-danmaku-x-roll');
    const result = await p.evaluate(async () => {
      const lane = document.querySelector('.bpx-player-row-dm-wrap');
      const v = document.querySelector('.bpx-player-video-wrap video');
      const template = lane.querySelector('.bili-danmaku-x-roll').cloneNode(false);
      template.removeAttribute('id');
      template.setAttribute('aria-hidden', 'true');
      template.dataset.qaSoak = '';
      const width = lane.clientWidth,
        height = lane.clientHeight,
        rows = [],
        errors = [],
        gaps = [],
        long = [];
      let added = 0,
        hidden = 0,
        stalled = 0,
        reverse = 0,
        minActive = Infinity,
        checked = 0,
        worst = 0;
      const make = (i) => {
        const n = template.cloneNode(false);
        n.textContent = '测试弹幕 ' + String(++added).padStart(4, '0') + ' · 丝滑';
        n.style.setProperty('--offset', Math.round(width * (0.85 + (0.13 * ((i * 79) % 101)) / 101)) + 'px');
        n.style.setProperty('--top', ((i * 29) % (height - 34)) + 'px');
        n.style.setProperty('--translateX', -(width + 240) + 'px');
        n.style.setProperty('--duration', '10s');
        return n;
      };
      const frame = () => new Promise(requestAnimationFrame);
      const seed = document.createDocumentFragment();
      for (let i = 0; i < 300; i++) {
        rows.push(make(i));
        seed.append(rows[i]);
      }
      lane.append(seed);
      await frame();
      await frame();
      const start = await frame(),
        q = v.getVideoPlaybackQuality(),
        t0 = v.currentTime;
      let prev = start,
        cursor = 0,
        next = 160,
        sampleAt = 0;
      const seen = new WeakMap();
      let pauses = 0;
      v.addEventListener('pause', () => pauses++);
      while (prev - start < 65000) {
        const t = await frame();
        if (t <= prev) continue;
        if (v.paused) throw new Error('Unexpected pause at ' + v.currentTime);
        const dt = t - prev;
        gaps.push(dt);
        if (dt > 34) long.push([Math.round(prev - start), Math.round(dt)]);
        const elapsed = t - start;
        // Sample several lanes before writing new nodes. Avoid read/write thrashing.
        if (elapsed >= sampleAt) {
          sampleAt = elapsed + 50;
          for (const i of [0, 36, 75, 110, 151, 184, 220, 265]) {
            const n = rows[i],
              r = n.getBoundingClientRect(),
              cs = getComputedStyle(n);
            if (
              !r.width ||
              !r.height ||
              cs.visibility !== 'visible' ||
              cs.display === 'none' ||
              +cs.opacity === 0
            )
              hidden++;
            const last = seen.get(n);
            if (last) {
              const dx = last.x - r.left,
                err = Math.abs(dx - ((t - last.t) * (width + 240)) / 10000);
              if (dx < -0.05) reverse++;
              if (Math.abs(dx) < 0.05) stalled++;
              errors.push(err);
              worst = Math.max(worst, err);
              checked++;
            }
            seen.set(n, { x: r.left, t });
          }
        }
        if (elapsed >= next) {
          // Rotate six rows every ~160ms. One complete pass takes about 8s.
          next += 160;
          for (let j = 0; j < 6; j++) {
            const n = make(cursor);
            rows[cursor].replaceWith(n);
            rows[cursor] = n;
            cursor = (cursor + 1) % rows.length;
          }
          minActive = Math.min(minActive, lane.querySelectorAll('[data-qa-soak]').length);
        }
        prev = t;
      }
      const after = v.getVideoPlaybackQuality(),
        seconds = +(v.currentTime - t0).toFixed(2);
      const moving = lane
        .getAnimations({ subtree: true })
        .filter((a) => a.effect.target?.hasAttribute('data-qa-soak') && a.playState === 'running').length;
      for (const n of rows) n.remove();
      const pct = (list, p) => +list.sort((a, b) => a - b)[Math.floor(list.length * p)].toFixed(2);
      return {
        pauses,
        seconds,
        added,
        minActive,
        moving,
        frames: gaps.length,
        fps: +((gaps.length * 1000) / (prev - start)).toFixed(2),
        p95: pct(gaps, 0.95),
        p99: pct(gaps, 0.99),
        maxMs: Math.round(Math.max(...gaps)),
        long,
        videoFrames: after.totalVideoFrames - q.totalVideoFrames,
        dropped: after.droppedVideoFrames - q.droppedVideoFrames,
        checked,
        hidden,
        stalled,
        reverse,
        errorP95: pct(errors, 0.95),
        worst: +worst.toFixed(2)
      };
    });
    console.log(result);
    fs.writeFileSync(process.env.REPORT || '.work/danmaku-soak.json', JSON.stringify(result, null, 2));
    assert.equal(result.pauses, 0);
    assert.equal(await p.locator('.bili-mini-mask').count(), 0);
    assert.equal(result.minActive, 300);
    assert.equal(result.moving, 300);
    assert.ok(result.seconds > 62 && result.checked > 5000 && result.fps > 50);
    assert.equal(result.hidden, 0);
    assert.equal(result.reverse, 0);
    assert.ok(result.errorP95 < 1);
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
