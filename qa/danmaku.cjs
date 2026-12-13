// Real DOM danmaku animation plus a reproducible, local burst. Never send a DM.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(18000);
    const c = await ctx.newCDPSession(p);
    await c.send('Performance.enable');
    const metrics = async () =>
      Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const delta = (a, b) =>
      Object.fromEntries(
        ['TaskDuration', 'ScriptDuration', 'RecalcStyleDuration', 'LayoutDuration'].map((k) => [
          k,
          Math.round((b[k] - a[k]) * 1000)
        ])
      );
    await p.setViewportSize({ width: 1920, height: 1080 });
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await p.waitForFunction(() => document.querySelector('.bpx-player-video-wrap video')?.readyState >= 2);
    await p.waitForTimeout(3200);
    await require('./guest.cjs')(p);
    await p
      .locator('.bpx-player-video-wrap video')
      .first()
      .evaluate(async (v) => {
        v.muted = true;
        if (v.paused) await v.play();
      });
    await p.waitForSelector('.bpx-player-row-dm-wrap .bili-danmaku-x-dm.bili-danmaku-x-roll');
    await p.evaluate(() => {
      const node = document.querySelector('.bpx-player-row-dm-wrap .bili-danmaku-x-dm.bili-danmaku-x-roll');
      const template = node.cloneNode(false);
      template.removeAttribute('id');
      template.setAttribute('aria-hidden', 'true');
      template.dataset.qaDm = '';
      // Retain Bilibili's own font, stroke, opacity, timing function and keyframes.
      const lane = node.parentElement;
      const width = lane.clientWidth,
        height = lane.clientHeight;
      const v = document.querySelector('.bpx-player-video-wrap video');
      window.qaBurst = async (count) => {
        const waitFrame = () => new Promise(requestAnimationFrame);
        const nodes = [];
        const host = document.createDocumentFragment();
        for (let i = 0; i < count; i++) {
          const dm = template.cloneNode(false);
          dm.textContent = '流畅度测试 · 弹幕 ' + String(i).padStart(3, '0');
          dm.style.setProperty(
            '--offset',
            Math.round(width * (0.58 + (0.39 * ((i * 79) % 101)) / 101)) + 'px'
          );
          dm.style.setProperty('--top', ((i * 29) % (height - 32)) + 'px');
          dm.style.setProperty('--translateX', -(width + 240) + 'px');
          dm.style.setProperty('--duration', '9s');
          host.append(dm);
          nodes.push(dm);
        }
        const start = performance.now();
        lane.append(host);
        await waitFrame();
        await waitFrame();
        const setupMs = Math.round(performance.now() - start);
        const sample = nodes[0];
        const laneStyle = getComputedStyle(lane).contain;
        const layerHint = getComputedStyle(sample).willChange;
        const keyframes = sample.getAnimations()[0]?.effect.getKeyframes();
        const duration = getComputedStyle(sample).animationDuration;
        const from = await waitFrame(),
          times = [],
          jump = [],
          progress = v.currentTime;
        let last = from,
          prior = sample.getBoundingClientRect().left,
          reversals = 0,
          stalls = 0,
          hidden = 0;
        const speed = (width + 240) / 9000;
        const first = v.getVideoPlaybackQuality();
        while (last - from < 3000) {
          const now = await waitFrame();
          if (now <= last) continue;
          const dt = now - last;
          times.push(dt);
          const r = sample.getBoundingClientRect();
          if (
            !r.width ||
            !r.height ||
            getComputedStyle(sample).visibility !== 'visible' ||
            Number(getComputedStyle(sample).opacity) === 0
          )
            hidden++;
          const dx = prior - r.left;
          if (dx < -0.05) reversals++;
          if (dx <= 0.05) stalls++;
          jump.push(Math.abs(dx - dt * speed));
          prior = r.left;
          last = now;
        }
        const q = v.getVideoPlaybackQuality();
        const running = new Set(
          lane
            .getAnimations({ subtree: true })
            .filter((a) => a.playState === 'running')
            .map((a) => a.effect.target)
        );
        const moving = nodes.filter((n) => n.isConnected && running.has(n)).length;
        const p95 = (values) => +values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)].toFixed(2);
        const result = {
          count,
          moving,
          laneStyle,
          layerHint,
          duration,
          keyframes: keyframes?.map((k) => k.transform),
          setupMs,
          elapsed: +(v.currentTime - progress).toFixed(2),
          frames: times.length,
          p95: p95(times),
          long: times.filter((t) => t > 34).length,
          maxMs: Math.round(Math.max(...times)),
          videoFrames: q.totalVideoFrames - first.totalVideoFrames,
          dropped: q.droppedVideoFrames - first.droppedVideoFrames,
          reversals,
          stalls,
          hidden,
          positionErrorP95: p95(jump)
        };
        for (const n of nodes) n.remove();
        return result;
      };
    });
    const rows = [];
    const configs = process.env.DM_TRIAL ? ['native', 'tuned', 'tuned', 'native'] : ['current', 'current'];
    for (const [i, mode] of configs.entries()) {
      const count = process.env.DM_TRIAL ? 240 : [120, 300][i];
      if (mode === 'tuned')
        await p
          .addStyleTag({ content: fs.readFileSync(process.env.DM_TRIAL, 'utf8') })
          .then((el) => el.evaluate((e) => (e.id = 'qa-tuned')));
      await p.waitForTimeout(450);
      const a = await metrics();
      const row = await p.evaluate((n) => window.qaBurst(n), count);
      const b = await metrics();
      rows.push({ ...row, mode, ms: delta(a, b) });
      console.log(JSON.stringify(rows.at(-1)));
      fs.writeFileSync(process.env.REPORT || '.work/danmaku.json', JSON.stringify(rows, null, 2));
      assert.equal(row.moving, count);
      assert.equal(row.duration, '9s');
      assert.ok(row.elapsed >= 2.6 && row.frames > 30);
      assert.equal(row.hidden, 0);
      assert.equal(row.reversals, 0);
      assert.ok(row.positionErrorP95 < 1, 'unexpected displacement of the moving text');
      if (mode === 'tuned') await p.evaluate(() => document.getElementById('qa-tuned')?.remove());
    }
    const toggle = p.locator('.bpx-player-dm-switch').first();
    await toggle.click();
    await p.waitForTimeout(350);
    const hidden = await p.evaluate(() => {
      const layer = document.querySelector('.bpx-player-row-dm-wrap');
      return (
        !layer ||
        !layer.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        !layer.querySelector('.bili-danmaku-x-show')
      );
    });
    assert.ok(hidden);
    await toggle.click();
    await p.waitForSelector('.bpx-player-row-dm-wrap .bili-danmaku-x-show', { timeout: 14000 });
    console.log('native toggle off/on OK');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
