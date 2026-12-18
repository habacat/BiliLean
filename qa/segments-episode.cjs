// OP/ED times come from the episode response already requested by the site.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const start = require('./start.cjs');
const source = fs.readFileSync('qa/fixtures/black.webm').toString('base64');
const bvid = 'BV1mguiz9EzU';
const first = {
  arc: { bvid, cid: 101 },
  supplement: { ogv_season_info: { season_id: 52 } },
  play_view_business_info: { episode_info: { ep_id: 1, cid: 101 } },
  video_info: {
    timelength: 20000,
    clip_info_list: [
      { clipType: 'CLIP_TYPE_OP', start: 1, end: 4 },
      { clipType: 'CLIP_TYPE_ED', start: 15, end: 18 },
      { clipType: 'other', start: 9, end: 14 }
    ]
  }
};
const episode = (id) => ({
  arc: { bvid: id === 7 ? undefined : bvid, cid: 101 + id },
  supplement: { ogv_episode_info: { episode_id: id }, ogv_season_info: { season_id: 52 } },
  video_extra: {
    clip_info: [
      { clip_type: 1, start: 2, end: 5 },
      { clip_type: 2, start: 13, end: 16 }
    ]
  },
  video_info: { timelength: [4, 6, 7].includes(id) ? 54000 : 20000, is_preview: [3, 6, 7].includes(id) }
});
const html = `<!doctype html><meta charset=utf-8><script>window.__playinfo__=${JSON.stringify({ code: 0, result: first })}</script>
<div id="bilibili-player"><div class="bpx-player-video-area"><video muted src="data:video/webm;base64,${source}"></video>
<div class="bpx-player-control-wrap"><div class="bpx-player-progress-area"><div class="bpx-player-progress"><div class="bpx-player-progress-schedule"></div></div></div>
<div class="bpx-player-shadow-progress-area"></div><div class="bpx-player-control-bottom-left"></div></div></div></div>`;
(async () => {
  const ctx = await start();
  try {
    const w = ctx.serviceWorkers()[0],
      p = ctx.pages()[0],
      errors = [],
      requests = [];
    let fullAccess = false;
    p.setDefaultTimeout(5000);
    ctx.on('weberror', (e) => errors.push(e.error().message));
    await ctx.setOffline(true);
    await w.evaluate(async () => {
      await chrome.storage.local.set({ episodeCommunity: false });
      globalThis.calls = 0;
      globalThis.fetch = async () => {
        calls++;
        throw Error('No external API for episodes');
      };
    });
    await p.route('**/*', async (r) => {
      const u = new URL(r.request().url());
      if (r.request().resourceType() === 'document')
        return r.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
      if (u.pathname === '/ogv/player/playview') {
        const id = Number(u.searchParams.get('ep_id'));
        requests.push(id);
        const data = episode(id);
        if (fullAccess) data.video_info = { timelength: 20000, is_preview: false };
        return r.fulfill({
          json: { code: 0, data },
          headers: { 'Access-Control-Allow-Origin': '*' }
        });
      }
      return r.abort();
    });
    const mark = '.bpx-player-progress-area .bl-segment-track i';
    const waitBars = (n) =>
      p.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length === n, [mark, n]);
    const v = p.locator('video');
    const set = (obj) => w.evaluate((obj) => chrome.storage.local.set(obj), obj);
    await p.goto('https://www.bilibili.com/bangumi/play/ss52');
    await waitBars(2);
    assert.deepEqual(
      await p
        .locator(mark)
        .evaluateAll((els) => els.map((el) => [el.dataset.category, el.style.left, el.style.width])),
      [
        ['intro', '5%', '15%'],
        ['outro', '75%', '15%']
      ]
    );
    await v.evaluate(async (v) => {
      v.currentTime = 1.3;
      await v.play();
    });
    await p.waitForSelector('.bl-skip button');
    assert.ok(await v.evaluate((v) => v.currentTime >= 4));
    await v.evaluate((v) => v.pause());
    await set({ segmentRules: { intro: { mode: 'off' }, outro: { mode: 'manual' } } });
    await waitBars(1);
    const change = async (id, late = false) => {
      await p.evaluate(
        async ([id, late]) => {
          const navigate = () => history.pushState({}, '', '/bangumi/play/ep' + id);
          if (!late) navigate();
          const r = await fetch('https://api.bilibili.com/ogv/player/playview?ep_id=' + id);
          const data = await r.json();
          if (data.data.arc.cid !== 101 + id) throw Error('Player reply changed');
          if (late) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            navigate();
          }
        },
        [id, late]
      );
    };
    await change(2);
    await waitBars(1);
    assert.equal(await p.locator(mark).evaluate((el) => el.style.left), '65%');
    await v.evaluate(async (v) => {
      v.currentTime = 13.2;
      await v.play();
    });
    await p.waitForSelector('.bl-skip-prompt button');
    await v.evaluate((v) => v.pause());
    assert.equal(await p.locator('.bl-skip button').textContent(), '跳过');
    await change(3);
    await waitBars(0);
    assert.equal(await p.locator('.bl-skip').count(), 0);
    await change(4);
    await p.waitForTimeout(200);
    await waitBars(0);
    await change(5);
    await waitBars(1);
    await set({ skipSponsors: false });
    await p.waitForSelector('.bl-segment-track', { state: 'detached' });
    await set({ skipSponsors: true });
    await waitBars(1);
    assert.equal(await p.locator(mark).evaluate((el) => el.style.left), '65%');
    assert.deepEqual(requests, [2, 3, 4, 5]);
    assert.equal(await w.evaluate(() => calls), 0);
    await change(6);
    await waitBars(1);
    assert.ok(
      Math.abs((await p.locator(mark).evaluate((e) => parseFloat(e.style.left))) - 1300 / 54) < 0.001
    );
    const locked = p.locator('.bl-trial-locked');
    assert.equal(await locked.count(), 2);
    assert.match(await p.locator('.bl-trial-label').textContent(), /试看至 00:20/);
    await set({ skipSponsors: false });
    await waitBars(0);
    assert.equal(await locked.count(), 2);
    await set({ previewRange: false });
    await locked.first().waitFor({ state: 'detached' });
    await set({ skipSponsors: true, previewRange: true });
    await waitBars(1);
    await w.evaluate((bvid) => {
      globalThis.fetch = async (url, req) => {
        calls++;
        if (req.method === 'POST') throw Error('Unexpected write');
        return Response.json([
          {
            videoID: bvid,
            segments: [
              { category: 'outro', cid: '107', actionType: 'skip', segment: [13, 16], videoDuration: 54 },
              { category: 'sponsor', cid: '107', actionType: 'skip', segment: [7, 9], videoDuration: 54 },
              {
                category: 'interaction',
                cid: '107',
                actionType: 'skip',
                segment: [18, 29],
                videoDuration: 54
              },
              { category: 'selfpromo', cid: '106', actionType: 'skip', segment: [6, 8], videoDuration: 20 }
            ]
          }
        ]);
      };
    }, bvid);
    await set({ episodeCommunity: true });
    await waitBars(2);
    await p.locator('.bl-segment-open').click();
    assert.equal(await p.locator('.bl-segment-add').count(), 0);
    assert.deepEqual(await p.locator(mark).evaluateAll((els) => els.map((e) => e.dataset.category)), [
      'sponsor',
      'outro'
    ]);
    await change(5);
    await waitBars(2);
    assert.equal(await locked.count(), 0);
    await p.locator('.bl-segment-open').click();
    await p.locator('.bl-segment-add').click();
    assert.equal(await p.locator('.bl-segment-editor').count(), 1);
    assert.equal(await w.evaluate(() => calls), 1);
    await set({ episodeCommunity: false });
    await waitBars(1);
    assert.equal(await p.locator('.bl-segment-editor').count(), 0);
    await set({ skipSponsors: false });
    await change(7, true);
    await locked.first().waitFor({ state: 'attached' });
    assert.equal(await locked.count(), 2);
    await set({ skipSponsors: true, episodeCommunity: true });
    await waitBars(1);
    await p.locator('.bl-segment-open').click();
    assert.equal(await p.locator('.bl-segment-add').count(), 0);
    assert.equal(await w.evaluate(() => calls), 1);
    await change(5);
    await waitBars(2);
    assert.equal(await locked.count(), 0);
    // Refresh the same episode after a change of entitlement. The local video
    // stands in for the replacement stream, without a real member account.
    await change(6);
    await locked.first().waitFor({ state: 'attached' });
    const reloadAccess = async (allowed) => {
      fullAccess = allowed;
      await p.evaluate(async () => {
        const response = await fetch('https://api.bilibili.com/ogv/player/playview?ep_id=6');
        await response.json();
      });
    };
    await reloadAccess(true);
    await locked.first().waitFor({ state: 'detached' });
    await waitBars(1);
    assert.equal(await p.locator('.bl-trial-boundary,.bl-trial-label').count(), 0);
    await p.locator('.bl-segment-open').click();
    assert.equal(await p.locator('.bl-segment-add').count(), 1);
    await reloadAccess(false);
    await locked.first().waitFor({ state: 'attached' });
    await waitBars(2);
    assert.equal(await p.locator('.bl-segment-add').count(), 0);
    assert.equal(await locked.count(), 2);
    console.log('Same episode preview, full access and preview again updated both tracks');
    assert.deepEqual(errors, []);
    console.log(
      'Native OP/ED, episode changes, preview bounds, community opt-out, matching CID and duplicates passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
