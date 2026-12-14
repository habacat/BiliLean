// Live guest A/B. Simulate client blocking at the same URLs on both builds.
// Count internal redirects separately from remote downloads. Never log query strings.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      worker = ctx.serviceWorkers()[0];
    const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
    const result = {
      version,
      filtered: {},
      local: 0,
      redirected: 0,
      downloaded: 0,
      blocked: 0,
      reporterErrors: 0,
      exceptions: [],
      heartbeat: 0,
      replies: 0
    };
    const sdk =
      /^https:\/\/s1\.hdslb\.com\/bfs\/seed\/(?:log\/report\/log-reporter|jinkela\/short\/(?:b-mirror\/biliMirror\.umd\.mini|reporter-pb\/index))\.js$/;
    const pb = 'https://s1.hdslb.com/bfs/seed/jinkela/short/reporter-pb/index.js';
    const risk = 'https://api.bilibili.com/x/internal/gaia-gateway/ExClimbWuzhi';
    // Playwright routing hides intermediate redirects from page.response.
    // Verify the original script and local target on the browser's network event.
    const cdp = await ctx.newCDPSession(p);
    const local = ctx.extensionURL + 'assets/placeholders/reports.js';
    cdp.on('Network.requestWillBeSent', ({ request, redirectResponse: from }) => {
      if (request.url === local && from?.status === 307 && sdk.test(from.url.split('?')[0]))
        result.redirected++;
    });
    await cdp.send('Network.enable');
    await p.route('**/*', (r) => {
      const url = new URL(r.request().url());
      const short = url.origin + url.pathname;
      if (url.hostname === 'data.bilibili.com' || short === pb || short === risk) {
        const key = url.pathname;
        result.filtered[key] = (result.filtered[key] || 0) + 1;
        return r.abort('blockedbyclient');
      }
      return r.continue();
    });
    p.on('response', (r) => {
      const url = r.url().split('?')[0];
      if (sdk.test(url) && r.ok()) result.downloaded++;
      if (r.ok() && url === local) result.local++;
      if (r.ok() && url.endsWith('/x/click-interface/web/heartbeat')) result.heartbeat++;
      if (r.ok() && /\/x\/v2\/reply\/(wbi\/)?main$/.test(url)) result.replies++;
    });
    p.on('console', (msg) => {
      if (/ERR_BLOCKED_BY_CLIENT/.test(msg.text())) result.blocked++;
      if (
        ['warning', 'error'].includes(msg.type()) &&
        /reporter-pb|reportObserver|ReporterPb|biliMirror/.test(msg.text())
      )
        result.reporterErrors++;
    });
    p.on('pageerror', (e) => result.exceptions.push(e.name));
    await p.goto('https://www.bilibili.com/video/BV1gA1LzxENZ/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await p.waitForFunction(() => document.querySelector('video')?.currentTime > 0, null, { timeout: 18000 });
    await p.waitForTimeout(3400);
    await p.mouse.wheel(0, 880);
    await p.waitForTimeout(4000);
    await p.mouse.wheel(0, -950);
    await p.waitForTimeout(1800);
    Object.assign(
      result,
      await p.evaluate(() => {
        const video = document.querySelector('video');
        return {
          played: video?.currentTime,
          error: video?.error?.code ?? null,
          comments: !!document.querySelector('bili-comments'),
          threads:
            document
              .querySelector('bili-comments')
              ?.shadowRoot?.querySelectorAll('bili-comment-thread-renderer').length || 0
        };
      })
    );
    console.log(JSON.stringify(result));
    if (process.env.REPORT) fs.writeFileSync(process.env.REPORT, JSON.stringify(result, null, 2));
    assert.ok(result.played > 0 && !result.error && result.comments && result.heartbeat && result.replies);
    if (process.env.BASELINE === '1') {
      assert.ok(result.filtered['/log/web'] > 0 && result.blocked > 0 && result.downloaded > 0);
    } else {
      assert.deepEqual(result.filtered, {});
      assert.deepEqual(result.exceptions, []);
      assert.equal(result.blocked + result.reporterErrors + result.downloaded, 0);
      assert.ok(result.redirected >= 2 && result.local >= 2);
    }
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
