// All contribution tests run in an offline browser, with a worker-local stub.
// Never write test segments to a community server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const start = require('./start.cjs');
const out = path.dirname(process.env.REPORT || '.work/report.json');
const bvid = 'BV1mguiz9EzU';
const url = 'https://www.bilibili.com/video/' + bvid + '/?p=2';
const fixture = fs.readFileSync('qa/fixtures/black.webm').toString('base64');
const track = '.bpx-player-progress-area .bl-segment-track';
const edge = '.bpx-player-shadow-progress-area .bl-segment-track';
const video =
  '<div class="bpx-player-video-wrap"><video muted src="data:video/webm;base64,' +
  fixture +
  '"></video></div>';
const controls = `<div class="bpx-player-control-wrap"><div class="bpx-player-control-entity">
  <div class="bpx-player-control-top"><div class="bpx-player-progress-area"><div class="bpx-player-progress-wrap"><div class="bpx-player-progress"><div class="bpx-player-progress-schedule"></div></div></div></div></div>
  <div class="bpx-player-control-bottom"><div class="bpx-player-control-bottom-left"><span>00:00 / 00:20</span></div><button class="bpx-player-ctrl-quality">清晰度</button></div>
  <div class="bpx-player-shadow-progress-area"><div class="bpx-player-progress-schedule"></div></div>
  </div></div>`;
const trial = `<div class="bpx-player-toast-row" id="trial"><div class="bpx-player-toast-item"><span class="bpx-player-toast-text">登录 免费享高清视频</span><span class="bpx-player-toast-confirm"><span class="bpx-player-toast-confirm-login">试看30秒</span></span></div></div>`;
const state = {
  bvid,
  cid: 202,
  videoData: {
    bvid,
    pages: [
      { page: 1, cid: 101 },
      { page: 2, cid: 202 }
    ]
  }
};
const html = `<!doctype html><meta charset=utf-8><style>
  body {margin:0}.bpx-player-video-area{position:relative;width:880px;height:495px;background:#000}
  video{width:100%;height:100%}.bpx-player-control-wrap{position:absolute;bottom:0;left:0;right:0;height:56px}
  .bpx-player-progress-area{padding:0 12px}.bpx-player-progress,.bpx-player-progress-schedule{position:relative;height:5px}
  .bpx-player-control-bottom,.bpx-player-control-bottom-left{display:flex;align-items:center;gap:10px;color:white;height:48px}
  .bpx-player-control-bottom{padding:0 12px;justify-content:space-between}.bpx-player-toast-wrap{position:absolute;right:8px;top:16px;color:white}
  </style><script>window.__INITIAL_STATE__=${JSON.stringify(state)}</script>
  <div id="bilibili-player"><div class="bpx-player-container"><div class="bpx-player-video-area">${video}${controls}
  <div class="bpx-player-toast-wrap">${trial}<div class="bpx-player-toast-row" id="standard"><div class="bpx-player-toast-item"><span class="bpx-player-toast-confirm">继续播放</span></div></div></div></div></div></div>
  <button class="bpx-player-toast-confirm-login" id="outside">登录</button>`;
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      w = ctx.serviceWorkers()[0],
      errors = [];
    ctx.on('weberror', (e) => errors.push(e.error().message));
    p.on('console', (m) => {
      if (m.text().startsWith('轻映')) errors.push(m.text());
    });
    p.setDefaultTimeout(5000);
    await ctx.setOffline(true);
    const set = (obj) => w.evaluate((obj) => chrome.storage.local.set(obj), obj);
    await set({ autoplay: false });
    await w.evaluate((bvid) => {
      globalThis.calls = [];
      globalThis.replies = [];
      globalThis.fetch = async (url, opts) => {
        const method = opts.method || 'GET';
        const record = {
          method,
          url,
          credentials: opts.credentials,
          referrerPolicy: opts.referrerPolicy,
          redirect: opts.redirect
        };
        calls.push(record);
        if (method === 'POST') {
          const body = JSON.parse(opts.body);
          const [item] = body.segments;
          record.fields = Object.keys(body).sort();
          record.cid = body.cid;
          record.video = body.videoID;
          record.agent = body.userAgent;
          record.duration = body.videoDuration;
          record.item = item;
          record.identity =
            /^[a-f0-9]{64}$/.test(body.userID) &&
            body.userID === (await chrome.storage.local.get('segmentUserId')).segmentUserId;
          const code = replies.shift();
          if (code === 'timeout') throw Error('dropped after writing');
          if (code === 'empty') return Response.json([]);
          if (code === 'malformed') return Response.json([{ ...item, UUID: 'example', segment: [0, 10] }]);
          if (code === 200)
            return Response.json([{ segment: item.segment, category: item.category, UUID: 'fixture-only' }]);
          return new Response('not a client message', { status: code || 500 });
        }
        const rows = [
          ['intro', 0, 1.5],
          ['sponsor', 2, 4],
          ['selfpromo', 3.5, 5],
          ['interaction', 5.1, 6.5],
          ['preview', 7, 8],
          ['padding', 8.5, 9.5],
          ['filler', 10, 11],
          ['music_offtopic', 12, 13],
          ['poi_highlight', 13.5, 13.5, 'poi'],
          ['jumpscare', 14, 15, 'mute'],
          ['outro', 17, 19.5],
          ['sponsor', 15, 16, 'mute'],
          ['sponsor', 0, 0, 'full'],
          ['aigc_video', 7, 10],
          ['jumpscare', 5, 8],
          ['intro', 2, 12, 'poi'],
          ['sponsor', 1, 4, 'skip', '101']
        ];
        return Response.json([
          {
            videoID: bvid,
            segments: rows.map(([category, a, b, actionType = 'skip', cid = '202']) => ({
              category,
              segment: [a, b],
              actionType,
              cid,
              videoDuration: 20
            }))
          }
        ]);
      };
    }, bvid);
    await p.route('**/*', (r) =>
      r.request().resourceType() === 'document'
        ? r.fulfill({ body: html, contentType: 'text/html; charset=utf-8' })
        : r.abort()
    );
    const calls = () => w.evaluate(() => calls);
    const identity = () =>
      w.evaluate(async () => Boolean((await chrome.storage.local.get('segmentUserId')).segmentUserId));
    const waitCount = (sel, n) =>
      p.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length === n, [sel, n]);
    const v = p.locator('video'),
      area = p.locator('.bpx-player-video-area');
    const seek = (t, play = true) =>
      v.evaluate(
        async (v, [t, play]) => {
          v.pause();
          v.currentTime = t;
          if (play) await v.play();
        },
        [t, play]
      );
    const at = () => v.evaluate((v) => v.currentTime);
    const undo = p.locator('.bl-skip:not(.bl-skip-prompt) button');
    const clickOpen = async () => {
      await p.mouse.move(340, 467);
      await p.locator('.bl-segment-open').click();
    };
    const add = async () => {
      await p.locator('.bl-segment-add').click();
      await p.locator('.bl-segment-editor').waitFor();
    };
    const waitText = (selector, part) =>
      p.waitForFunction(
        ([sel, text]) => document.querySelector(sel)?.textContent.includes(text),
        [selector, part]
      );
    await p.goto(url);
    await waitCount(track + ' i', 12);
    await waitCount(edge + ' i', 12);
    assert.equal((await calls()).length, 1);
    assert.equal(await identity(), false);
    assert.equal((await calls())[0].url, 'https://bsb.prts.cc/api/skipSegments/7740');
    assert.equal(await p.locator('#trial').isVisible(), false);
    assert.equal(await p.locator('#standard').isVisible(), true);
    assert.equal(await p.locator('#outside').isVisible(), true);
    await p.locator('.bpx-player-toast-wrap').evaluate((el) => {
      el.insertAdjacentHTML(
        'beforeend',
        `<div class="bpx-player-toast-row" id="hd-login">
        <div class="bpx-player-toast-item"><span class="bpx-player-toast-text">登录免费享高清画质</span>
        <span class="bpx-player-toast-confirm">立即登录</span></div></div>`
      );
    });
    const offer = p.locator('#hd-login');
    await offer.waitFor({ state: 'hidden' });
    await offer.locator('.bpx-player-toast-text').evaluate((el) => (el.textContent = '已为你跳过片头'));
    await offer.waitFor({ state: 'visible' });
    await offer.locator('.bpx-player-toast-text').evaluate((el) => (el.textContent = '请登录后继续观看'));
    assert.ok(await offer.isVisible());
    await p
      .locator('#trial')
      .evaluate((el) => (el.outerHTML = el.outerHTML.replace('试看30秒', '新版高清体验')));
    assert.equal(await p.locator('#trial').isVisible(), false);
    await p.mouse.move(330, 464);
    const bar = p.locator(track + ' [data-category=sponsor]').first();
    const ratio = await bar.evaluate((el) => [
      el.style.left,
      el.style.width,
      getComputedStyle(el).pointerEvents
    ]);
    assert.deepEqual(ratio, ['10%', '10%', 'none']);
    await area.screenshot({ path: path.join(out, 'segments-types.png') });
    await p.locator('.bpx-player-control-wrap').evaluate((el) => (el.outerHTML = el.outerHTML));
    await waitCount(track + ' i', 12);
    await waitCount(edge + ' i', 12);
    assert.equal(await p.locator('.bl-segment-open').count(), 1);
    console.log('11 types, two tracks, remount, trial variants and sibling controls passed');
    await p.locator('.bpx-player-ctrl-quality').click();
    await seek(0.1);
    await waitText('.bl-skip', '片头');
    assert.ok((await at()) >= 1.5);
    await undo.click();
    await p.waitForTimeout(190);
    assert.ok((await at()) < 1.25);
    await seek(2.2);
    await waitText('.bl-skip', '口播广告');
    assert.ok((await at()) >= 4 && (await at()) < 5);
    await undo.click();
    await seek(2.5);
    await p.waitForTimeout(210);
    assert.ok((await at()) < 3.8);
    await seek(17.2);
    await waitText('.bl-skip', '片尾');
    assert.ok((await at()) >= 19.5);
    await undo.click();
    await seek(9.8, false);
    const popup = await ctx.newPage();
    await popup.goto(ctx.popupURL);
    await popup.waitForSelector('#enabled:enabled');
    const ready = ctx.waitForEvent('page');
    await popup.click('#segment-options');
    const options = await ready;
    await options.waitForSelector('#segment-intro', { timeout: 6000 });
    assert.ok(options.url().endsWith('#segments'));
    await options.screenshot({ path: path.join(out, 'segments-settings.png'), fullPage: true });
    const select = (key) => options.locator('#segment-' + key);
    assert.equal(await select('intro').inputValue(), 'once');
    assert.equal(await select('selfpromo').inputValue(), 'mark');
    assert.equal(await select('jumpscare').locator('option').count(), 2);
    assert.equal(await select('interaction').locator('option').count(), 5);
    await select('selfpromo').selectOption('manual');
    await select('sponsor').selectOption('always');
    await select('filler').selectOption('off');
    await waitCount(track + ' i', 11);
    await options.getByLabel('口播广告标记颜色').fill('#ab1234');
    await p.waitForFunction(
      (sel) => getComputedStyle(document.querySelector(sel)).backgroundColor === 'rgb(171, 18, 52)',
      track + ' [data-category=sponsor]'
    );
    await options.reload();
    await options.waitForSelector('#segment-intro');
    assert.equal(await select('selfpromo').inputValue(), 'manual');
    await options.uncheck('#segmentMarkers');
    await waitCount(track + ' i', 0);
    await options.check('#segmentMarkers');
    await waitCount(track + ' i', 11);
    await p.bringToFront();
    await seek(4.15);
    await waitText('.bl-skip', '自我推广');
    const manual = p.locator('.bl-skip-prompt button');
    assert.equal(await manual.innerText(), '跳过');
    await manual.click();
    assert.ok((await at()) >= 5);
    await undo.click();
    await seek(2.05);
    await waitText('.bl-skip', '口播广告');
    await undo.click();
    await p.waitForTimeout(200);
    assert.ok((await at()) < 3.8);
    await seek(8, false);
    await p.waitForFunction(() => !document.querySelector('video').seeking);
    await seek(2.12);
    await waitText('.bl-skip', '口播广告');
    assert.ok((await at()) >= 4);
    await seek(15.2);
    await p.waitForTimeout(170);
    assert.ok((await at()) < 15.9);
    await seek(6.9, false);
    await clickOpen();
    await p.locator('.bl-segment-list button').filter({ hasText: '精彩时刻' }).click();
    assert.ok(Math.abs((await at()) - 13.5) < 0.15);
    assert.equal(await v.evaluate((v) => v.paused), true);
    console.log(
      'Default skip, undo, once, always, mark, manual, disabled, colors, persistence and point seek passed'
    );
    await options.click('#segment-reset');
    await waitCount(track + ' i', 12);
    await p.bringToFront();
    await seek(6.8, false);
    await clickOpen();
    await add();
    const form = p.locator('.bl-segment-editor'),
      startTime = form.getByLabel('起点', { exact: true }),
      end = form.getByLabel('终点', { exact: true });
    const submit = form.getByRole('button', { name: '提交到社区' });
    await seek(6.625, false);
    await form.getByRole('button', { name: '用当前时间设为起点' }).click();
    assert.equal(await startTime.inputValue(), '00:06.625');
    await end.fill('04:63');
    await submit.click();
    await waitText('.bl-segment-status', '填写');
    await end.fill('6.55');
    await submit.click();
    await waitText('.bl-segment-status', '终点要晚');
    await end.fill('26');
    await submit.click();
    await waitText('.bl-segment-status', '超出');
    await startTime.fill('2');
    await end.fill('4');
    await submit.click();
    await waitText('.bl-segment-status', '重复');
    await startTime.fill('00:06.750');
    await seek(9.125, false);
    await form.getByRole('button', { name: '用当前时间设为终点' }).click();
    await form.locator('select').selectOption('preview');
    await waitCount('.bl-segment-draft', 2);
    await form.getByRole('button', { name: '预览跳过' }).click();
    await p.waitForFunction(() => document.querySelector('video').currentTime >= 9.125);
    await waitText('.bl-segment-status', '已预览跳过');
    await v.evaluate((v) => v.pause());
    await submit.evaluate((el) => el.click());
    assert.equal(await identity(), false);
    let dialogs = [];
    let answer = false;
    p.on('dialog', async (d) => {
      dialogs.push(d.message());
      if (answer) await d.accept();
      else await d.dismiss();
    });
    await submit.click();
    assert.match(dialogs[0], /回顾与预告.*00:06.750.*00:09.125/);
    assert.match(dialogs[0], /BV1mguiz9EzU.*202/);
    assert.equal((await calls()).length, 1);
    assert.equal(await identity(), false);
    await w.evaluate(() => {
      replies.push(409, 429, 403, 'timeout', 'empty', 'malformed', 200);
    });
    answer = true;
    for (const err of ['相同标记', '频繁', '未接受', '未能确认', '未能确认', '未能确认']) {
      await submit.click();
      await waitText('.bl-segment-status', err);
      assert.equal(await startTime.inputValue(), '00:06.750');
    }
    await submit.click();
    await waitText('.bl-segment-status', '已提交到社区');
    await waitCount(track + ' i', 13);
    const posts = (await calls()).slice(1);
    assert.equal(posts.length, 7);
    assert.equal(dialogs.length, 8);
    for (const data of posts) {
      assert.deepEqual(data.fields, ['cid', 'segments', 'userAgent', 'userID', 'videoDuration', 'videoID']);
      assert.equal(data.url, 'https://bsb.prts.cc/api/skipSegments');
      assert.equal(data.credentials, 'omit');
      assert.equal(data.referrerPolicy, 'no-referrer');
      assert.equal(data.redirect, 'error');
      assert.equal(data.cid, '202');
      assert.equal(data.video, bvid);
      assert.equal(data.duration, 20);
      assert.equal(data.identity, true);
      assert.match(data.agent, /^BiliLean\//);
      assert.deepEqual(data.item, { category: 'preview', actionType: 'skip', segment: [6.75, 9.125] });
    }
    await add();
    await options.uncheck('#segmentEditor');
    await waitCount('.bl-segment-panel', 0);
    await p.bringToFront();
    await clickOpen();
    assert.equal(await p.locator('.bl-segment-add').count(), 0);
    await options.uncheck('#skipSponsors');
    await waitCount('.bl-segment-track,.bl-segment-panel,.bl-segment-open', 0);
    await options.check('#skipSponsors');
    await waitCount(track + ' i', 12);
    assert.equal((await calls()).length, 9); // Successful POST invalidated the cached prefix.
    await set({ ads: false, skipSponsors: false });
    await p.reload();
    await p.waitForSelector('html[data-bl-video]', { state: 'attached' });
    assert.equal(await p.locator('#trial').isVisible(), true);
    assert.equal(await p.locator('.bl-segment-open').count(), 0);
    assert.equal((await calls()).length, 9);
    await set({ ads: true, skipSponsors: true });
    await p.reload();
    await waitCount(track + ' i', 12);
    assert.equal(await p.locator('#trial').isVisible(), false);
    await set({ enabled: false });
    await waitCount('.bl-segment-open', 0);
    assert.equal(await p.locator('#trial').isVisible(), true);
    assert.deepEqual(errors, []);
    console.log(
      'Offline preview, invalid ranges, review/cancel, no synthetic submit, failed replies, confirmed payload, cache invalidation and opt-out passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
