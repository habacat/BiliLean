// Replay a wheel gesture with the video playing, then exercise manual mini mode.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const url = 'https://www.bilibili.com/video/BV1gA1LzxENZ/';
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      c = await ctx.newCDPSession(p);
    const scripts = [],
      issues = [];
    p.on('request', (r) => {
      if (r.url().includes('/commentpc/bili-comments.js')) scripts.push(r.resourceType());
    });
    p.on('console', (m) => {
      if (/preload|轻映/i.test(m.text())) issues.push(m.text().slice(0, 140));
    });
    p.on('pageerror', (e) => issues.push(e.message));
    await c.send('Performance.enable');
    const metrics = async () =>
      Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const delta = (a, b) =>
      Object.fromEntries(
        ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].map((k) => [
          k,
          Math.round((b[k] - a[k]) * 1000)
        ])
      );
    p.setDefaultTimeout(16500);
    await p.addInitScript(() => {
      const tasks = (window.qaTasks = []);
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          tasks.push({
            start: Math.round(e.startTime),
            duration: Math.round(e.duration),
            scripts: e.scripts
              ?.filter((s) => s.duration > 8)
              .map((s) => [
                s.sourceURL?.split('?')[0].split('/').pop(),
                s.sourceFunctionName,
                Math.round(s.duration)
              ])
              ?.slice(0, 6)
          });
      }).observe({ type: 'long-animation-frame', buffered: true });
    });
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(
      () =>
        document.querySelector('.bpx-player-video-wrap video')?.readyState >= 2 &&
        document.querySelector('bili-comments') &&
        document.querySelector('.mini-player-window')
    );
    await p.waitForTimeout(2700);
    await require('./guest.cjs')(p);
    const snapshot = () =>
      p.evaluate(() => {
        const video = document.querySelector('.bpx-player-video-wrap video');
        const root = document.querySelector('bili-comments')?.shadowRoot;
        const threads = [...(root?.querySelectorAll('bili-comment-thread-renderer') || [])];
        const vm = document.querySelector('.mini-player-window')?.parentElement.__vue__;
        const anchor = document.getElementById(vm.targetId) || document.querySelector(vm.targetId);
        return {
          anchor: vm.targetId,
          top: anchor?.getBoundingClientRect().top,
          vTop: video.getBoundingClientRect().top,
          bodyH: document.body.scrollHeight,
          canOpen: vm?.miniCanOpen,
          miniShow: vm?.miniShow,
          miniStatus: vm?.miniStatus,
          y: scrollY,
          width: video.getBoundingClientRect().width,
          t: +video.currentTime.toFixed(2),
          paused: video.paused,
          radius: getComputedStyle(document.querySelector('.bpx-player-container')).borderRadius,
          mini: document.querySelector('.bpx-player-container')?.dataset.screen === 'mini',
          key: localStorage.getItem('b_miniplayer'),
          count: threads.length,
          styled: threads.filter(
            (t) =>
              t.shadowRoot?.querySelector('bili-comment-renderer')?.shadowRoot?.adoptedStyleSheets.length > 1
          ).length
        };
      });
    await p
      .locator('.bpx-player-video-wrap video')
      .first()
      .evaluate(async (v) => {
        v.muted = true;
        if (v.paused) await v.play();
      });
    await p.waitForFunction(() =>
      document
        .querySelector('bili-comments')
        ?.shadowRoot?.querySelector('bili-comment-renderer, bili-comment-thread-renderer')
    );
    const before = await snapshot();
    await p.mouse.move(500, 630);
    const a = await metrics();
    await p.evaluate(() => {
      const frames = (window.qaFrames = []);
      const tick = (t) => {
        frames.push(t);
        if (window.qaRunning) requestAnimationFrame(tick);
      };
      window.qaRunning = true;
      window.qaStart = performance.now();
      requestAnimationFrame(tick);
    });
    await p.mouse.wheel(0, 1300);
    await p.waitForTimeout(1500);
    const b = await metrics(),
      down = await snapshot();
    const timing = await p.evaluate(() => {
      window.qaRunning = false;
      const gaps = qaFrames
        .slice(1)
        .map((t, i) => t - qaFrames[i])
        .sort((a, b) => a - b);
      const resources = performance
        .getEntriesByType('resource')
        .filter((e) => e.name.includes('/commentpc/bili-comments.js') || e.name.includes('/reply/wbi/main'))
        .map((e) => ({
          path: e.name.split('?')[0],
          by: e.initiatorType,
          start: Math.round(e.startTime),
          end: Math.round(e.responseEnd)
        }));
      return {
        resources,
        p95: Math.round(gaps[Math.floor(gaps.length * 0.95)]),
        max: Math.round(gaps.at(-1)),
        over50: gaps.filter((t) => t > 50).length,
        frames: gaps.length,
        long: qaTasks.filter((e) => e.start >= qaStart),
        commentTasks: qaTasks
          .filter((e) => e.start < qaStart && e.scripts?.some((s) => s[0]?.includes('comments')))
          .slice(-4)
      };
    });
    const result = { before, down, ms: delta(a, b), timing, scripts, issues };
    console.log(JSON.stringify(result));
    fs.writeFileSync(process.env.REPORT || '.work/discussion.json', JSON.stringify(result, null, 2));
    assert.equal(down.mini, true);
    assert.equal(down.radius, '0px');
    assert.ok(
      down.width < before.width &&
        down.y > 800 &&
        !down.paused &&
        down.t > before.t &&
        down.count > 0 &&
        down.styled > 0
    );
    assert.equal(down.key, before.key);
    assert.deepEqual(issues, []);
    assert.equal(scripts.length, 1);
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await p.waitForTimeout(1500);
    const back = await snapshot();
    console.log('back', back);
    assert.equal(back.width, before.width);
    assert.equal(back.radius, before.radius);
    assert.ok(!back.paused);
    assert.ok(!back.mini);
    assert.equal(back.key, before.key);
    await p.mouse.wheel(0, 1300);
    const mini = p.locator('.bpx-player-container[data-screen=mini]');
    await mini.waitFor({ timeout: 5000 });
    const toggle = p.locator('.mini-player-window').first();
    await toggle.click();
    await mini.waitFor({ state: 'detached', timeout: 5000 });
    const closed = await snapshot();
    assert.equal(closed.width, before.width);
    await toggle.click();
    await mini.waitFor({ timeout: 5000 });
    console.log('automatic entry, return, native manual close/open, continuous playback OK');
    result.back = back;
    result.manual = true;
    fs.writeFileSync(process.env.REPORT || '.work/discussion.json', JSON.stringify(result, null, 2));
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
