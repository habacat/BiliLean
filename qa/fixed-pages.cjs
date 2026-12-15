// Simulate the plain-text document delivered by DNR, deliberately without any
// native markup or page state. fixed-live verifies actual response rewriting.
const start = require('./start.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const out = path.dirname(process.env.REPORT || '.work/report.json');
const home = 'https://www.bilibili.com/';
const bvid = 'BV1234567890';
const video = home + 'video/' + bvid + '/';
const source = 'https://media.bilivideo.com/upgcxcode/01/02/';
const bytes = fs.readFileSync('qa/fixtures/black.webm');
const archive = (n) => ({
  bvid: 'BV' + String(n).padStart(10, '0'),
  title: '作品 ' + n,
  owner: { mid: 123, name: '同名作者' },
  stat: { view: n * 1000 },
  duration: 721
});
const view = {
  ...archive(13),
  bvid,
  aid: 123,
  title: '测试 <svg onload=alert(1)>',
  desc: '简介',
  pages: [
    { page: 1, cid: 1001, part: '开篇' },
    { page: 2, cid: 1002, part: '中篇' },
    { page: 3, cid: 1003, part: '下篇' }
  ]
};
const responseHeaders = (url) => ({
  'access-control-allow-origin': new URL(url).origin,
  'access-control-allow-credentials': 'true'
});
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      panel = await ctx.newPage(),
      errors = [],
      requests = [],
      media = [];
    p.setDefaultTimeout(6500);
    ctx.on('weberror', (e) => errors.push(e.error().message));
    await panel.goto(ctx.popupURL);
    await panel.waitForSelector('#enabled:enabled');
    await panel.evaluate(() =>
      chrome.storage.local.set({ autoplay: false, skipSponsors: false, commentFilters: '隐藏词' })
    );
    const rules = () => panel.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets());
    assert.ok(!(await rules()).includes('fixed'));
    await panel.check('#fixed');
    await panel.waitForSelector('#enabled:enabled');
    for (const key of ['fixed', 'fixedFeed', 'fixedSpace']) assert.ok((await rules()).includes(key));
    await p.bringToFront();
    let mode = '',
      searches = 0,
      note = '',
      coverRequests = 0;
    const search = 'https://search.bilibili.com/all?keyword=测试&order=click&page=3&o=40';
    await p.route('**/*', async (r) => {
      const req = r.request(),
        u = new URL(req.url()),
        q = u.searchParams;
      if (req.resourceType() === 'document') {
        if (q.has('bl_original'))
          return r.fulfill({ contentType: 'text/html', body: '<p id="native">原站</p>' });
        return r.fulfill({
          contentType: 'text/plain',
          body: 'completely replaced frontend\n<script>window.site=true</script><img src="https://unrelated.example/track">'
        });
      }
      if (u.href.startsWith(source)) {
        media.push(u.pathname.split('/').pop());
        if (mode === 'no-media' || u.href.endsWith('failed.mp4')) return r.fulfill({ status: 503 });
        const start = Number(req.headers().range?.match(/^bytes=(\d+)/)?.[1] || 0);
        return r.fulfill({
          status: 206,
          contentType: 'video/webm',
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${start}-${bytes.length - 1}/${bytes.length}`
          },
          body: bytes.subarray(start)
        });
      }
      if (u.href.includes('unrelated.example')) coverRequests++;
      if (u.hostname !== 'api.bilibili.com') return r.abort();
      const headers = responseHeaders(p.url());
      const ok = (data) => r.fulfill({ headers, json: { code: 0, data } });
      const fail = (code) => r.fulfill({ headers, json: { code, data: {} } });
      assert.equal(req.method(), 'GET');
      requests.push([u.pathname, Object.fromEntries(q)]);
      switch (u.pathname.slice(3)) {
        case 'web-interface/wbi/index/top/feed/rcmd':
          return ok({
            item: [{ ...archive(1), goto: 'av' }, { goto: 'av', ...archive(2), is_ad: true }, null]
          });
        case 'web-interface/search/type':
          searches++;
          if (mode === 'search-fail') return r.fulfill({ headers, status: 503 });
          return ok({
            page: Number(q.get('page')),
            numPages: 7,
            result: [
              { type: 'video', ...archive(1), duration: '61:2', author: '同名作者', mid: 123 },
              { type: 'video', ...archive(2), author: '同名作者', mid: 567 }
            ]
          });
        case 'web-interface/history/cursor':
          return ok({
            list: [
              {
                title: '从上次继续',
                history: { business: 'archive', bvid, page: 2 },
                duration: 100,
                progress: 7,
                view_at: 1700000000
              }
            ]
          });
        case 'web-interface/popular':
          return ok({ list: [archive(1)], no_more: true });
        case 'v2/history/toview/web':
          return ok({ list: [{ ...view, cid: 1002, progress: 6 }] });
        case 'space/wbi/arc/search':
          return mode === 'fallback'
            ? fail(-352)
            : ok({
                list: {
                  vlist: [
                    { ...archive(1), mid: 123, author: '同名作者' },
                    { ...archive(2), mid: 456, author: '同名作者' }
                  ]
                },
                page: { count: 1 }
              });
        case 'web-interface/card':
          return ok({ card: { name: '同名作者', mid: 123 } });
        case 'v3/fav/folder/created/list-all':
          return ok({
            list: [
              { title: '全部', id: 2001 },
              { title: '音乐', id: 2002 }
            ]
          });
        case 'v3/fav/resource/list':
          return ok({ medias: [archive(Number(q.get('media_id')))], has_more: false });
        case 'polymer/web-dynamic/v1/feed/all':
          return ok({
            items: [
              { id_str: '1000', modules: { module_dynamic: { major: { archive: archive(3) } } } },
              {
                id_str: '1001',
                modules: { module_dynamic: { additional: { type: 'ADDITIONAL_TYPE_GOODS' } } }
              },
              ...(q.get('offset')
                ? [{ id_str: '1002', modules: { module_dynamic: { desc: { text: '新动态' } } } }]
                : [])
            ],
            has_more: true,
            offset: 'next'
          });
        case 'web-interface/view/detail':
          if (mode === 'verify')
            return r.fulfill({ headers, json: { code: -352, data: { v_voucher: 'required' } } });
          if (mode === 'login') return fail(-101);
          if (mode === 'fallback-view') return r.fulfill({ headers, status: 503 });
          return ok({
            View: {
              ...view,
              bvid: mode === 'wrong' ? 'BV9876543210' : bvid,
              rights: { is_stein_gate: mode === 'interactive', ugc_pay: mode === 'paid' }
            },
            Related: Array.from({ length: 14 }, (_, i) => archive(i + 1))
          });
        case 'web-interface/view':
          return ok(view);
        case 'player/playurl':
          if (mode === 'offline') return r.fulfill({ headers, status: 503 });
          return ok({
            quality: +q.get('qn'),
            accept_quality: [64, 16],
            accept_description: ['高清 720P', '流畅 360P'],
            is_drm: mode === 'drm',
            is_preview: mode === 'preview',
            durl: [
              {
                url: 'https://unrelated.example/upgcxcode/invalid.mp4',
                backup_url: [source + 'failed.mp4', source + q.get('qn') + '.mp4']
              },
              ...(mode === 'multi' ? [{ url: source + 'second.mp4' }] : [])
            ]
          });
        case 'v2/reply':
          return ok({
            page: { count: 3 },
            replies: [
              {
                rpid: 1,
                mid: 123,
                member: { uname: '测试' },
                content: { message: '正常评论' },
                reply_control: { location: 'IP属地：测试' }
              },
              { rpid: 2, mid: 124, content: { message: '隐藏词' } },
              {
                rpid: 3,
                mid: 125,
                content: { message: '推广', jump_url: { a: { extra: { goods_item_id: 123 } } } }
              }
            ]
          });
        case 'v1/dm/list.so':
          return r.fulfill({
            headers,
            contentType: 'text/xml',
            body: '<i><d p="7.5,1">滚动弹幕</d><d p="7.4,8">忽略</d></i>'
          });
        default:
          note = u.pathname;
          return r.abort();
      }
    });
    const go = async (url) => {
      await p.goto(url);
      await p.waitForSelector('html[data-bl-fixed] #bl-home nav');
      assert.equal(await p.evaluate(() => window.site), undefined);
      assert.equal(await p.locator('pre,script').count(), 0);
    };
    const first = async () => {
      await p.waitForSelector('main h3');
      return p.locator('main h3').first().textContent();
    };
    await go(home);
    assert.equal(await first(), '作品 1');
    assert.equal(await p.locator('main article').count(), 1);
    await p.click('.refresh');
    await p.waitForSelector('.feed-back');
    assert.deepEqual(
      requests.filter(([s]) => s.includes('feed/rcmd')).map(([, params]) => params.fresh_idx),
      ['1', '2']
    );
    mode = 'search-fail';
    await go(search);
    await p.getByRole('button', { name: '重试' }).waitFor();
    mode = '';
    await p.getByRole('button', { name: '重试' }).click();
    assert.equal(await first(), '作品 1');
    assert.equal(await p.locator('main .duration').first().textContent(), '1:01:02');
    await p.selectOption('.duration-filter', '4');
    await p.waitForURL(/duration=4/);
    await first();
    const dest = new URL(p.url());
    assert.equal(dest.pathname, '/video');
    assert.equal(dest.searchParams.get('order'), 'click');
    assert.equal(dest.searchParams.get('page'), '1');
    assert.equal(dest.searchParams.has('o'), false);
    assert.equal(requests.at(-1)[1].duration, '4');
    await p.click('.bar .pages a');
    await first();
    assert.equal(requests.at(-1)[1].page, '2');
    assert.equal(requests.at(-1)[1].duration, '4');
    assert.equal(searches, 4);
    await go(home + 'history');
    assert.equal(await first(), 'P2 从上次继续');
    assert.equal(await p.locator('main article > a').getAttribute('href'), video + '?p=2&t=7');
    await go(home + 'v/popular/all');
    assert.equal(await first(), '作品 1');
    await go(home + 'list/watchlater');
    await first();
    assert.equal(await p.locator('main article > a').getAttribute('href'), video + '?p=2&t=6');
    for (mode of ['', 'fallback']) {
      await go('https://space.bilibili.com/123/upload/video');
      assert.equal(await first(), '作品 1');
      assert.equal(await p.locator('main article').count(), 1);
      assert.equal(await p.locator('.list-note').isVisible(), !!mode);
    }
    await go('https://space.bilibili.com/123/favlist?fid=2002');
    assert.equal(await first(), '作品 2002');
    await p.selectOption('.fixed-list-bar select', '2001');
    await p.waitForURL(/fid=2001/);
    assert.equal(await first(), '作品 2001');
    await go('https://t.bilibili.com/');
    assert.equal(await first(), '作品 3');
    await p.click('.pages button');
    await p.getByText('新动态').waitFor();
    assert.equal(await p.locator('main article').count(), 2);
    assert.ok(await p.locator('.pages button').isHidden());
    console.log(
      'Independent home, search retry and paging, history, popular, later, space, favorites and dynamic passed'
    );
    mode = '';
    await go(video + '?p=2&t=7');
    const loaded = () => p.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    await loaded();
    const state = () =>
      p.locator('video').evaluate((v) => [Math.floor(v.currentTime), v.paused, v.videoWidth]);
    assert.deepEqual(await state(), [7, true, 640]);
    assert.ok(media.includes('failed.mp4') && media.includes('64.mp4'));
    assert.equal(requests.find(([s]) => s.endsWith('/playurl'))[1].cid, '1002');
    assert.equal(await p.locator('.fixed-parts [aria-current]').innerText(), 'P2　中篇');
    assert.equal(await p.locator('h1 svg').count(), 0);
    assert.equal(await p.locator('.fixed-related article').count(), 12);
    await p.locator('.fixed-comments').scrollIntoViewIfNeeded();
    await p.waitForSelector('.fixed-comment');
    assert.equal(await p.locator('.fixed-comment').count(), 1);
    assert.match(await p.innerText('.fixed-comments'), /正常评论/);
    await p.selectOption('.fixed-tools select', '16');
    await p.waitForFunction(() => document.querySelector('video').currentSrc.endsWith('16.mp4'));
    await loaded();
    assert.deepEqual(await state(), [7, true, 640]);
    assert.ok(!requests.some(([s]) => s.includes('list.so')));
    await p.getByRole('button', { name: '开启弹幕' }).click();
    await p.getByRole('button', { name: '关闭弹幕' }).waitFor();
    await p.locator('video').evaluate((v) => v.play());
    await p.waitForSelector('.fixed-danmaku span');
    assert.equal(await p.locator('.fixed-danmaku span').innerText(), '滚动弹幕');
    await p.locator('video').evaluate((v) => {
      v.pause();
      v.currentTime = 1;
    });
    await p.waitForSelector('.fixed-danmaku span', { state: 'detached' });
    await p.getByRole('button', { name: '关闭弹幕' }).click();
    await p.keyboard.press('v');
    assert.equal(await p.locator('video').evaluate((v) => v.playbackRate), 1.1);
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press('Space');
    await p.waitForFunction(() => document.querySelector('video').currentTime > 1.2);
    await p.selectOption('.fixed-tools select', '64');
    await p.waitForFunction(() => {
      const v = document.querySelector('video');
      return v.currentSrc.endsWith('64.mp4') && v.readyState >= 2 && !v.paused && v.currentTime > 1.2;
    });
    assert.equal(await p.locator('video').evaluate((v) => v.playbackRate), 1.1);
    await p.locator('video').evaluate((v) => v.pause());
    const held = await state();
    mode = 'no-media';
    await p.selectOption('.fixed-tools select', '16');
    const retryMedia = p.locator('.fixed-tools .status button');
    await retryMedia.waitFor();
    mode = '';
    await retryMedia.click();
    await loaded();
    assert.deepEqual(await state(), held);
    assert.equal(await p.locator('video').evaluate((v) => v.playbackRate), 1.1);
    assert.equal(await p.locator('.fixed-tools select').inputValue(), '16');
    for (const width of [1440, 980, 760, 390, 320]) {
      await p.setViewportSize({ width, height: 830 });
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `overflow ${width}`
      );
      if (width === 390) await p.screenshot({ path: path.join(out, 'fixed-mobile.png') });
    }
    await p.locator('.fixed-parts a').last().click();
    await loaded();
    assert.equal(requests.filter(([s]) => s.endsWith('/playurl')).at(-1)[1].cid, '1003');
    await p.locator('nav a').last().click();
    await p.waitForSelector('#native');
    assert.equal(await p.locator('#bl-home').count(), 0);
    await go(home + 'video/av123/?cid=1002&t=3');
    await loaded();
    assert.equal(requests.filter(([s]) => s.endsWith('/view/detail')).at(-1)[1].aid, '123');
    assert.equal(requests.filter(([s]) => s.endsWith('/playurl')).at(-1)[1].cid, '1002');
    assert.deepEqual(await state(), [3, true, 640]);
    for (mode of [
      'wrong',
      'verify',
      'login',
      'paid',
      'interactive',
      'drm',
      'preview',
      'multi',
      'offline',
      'fallback-view'
    ]) {
      const before = media.length;
      const start = requests.length;
      await go(video);
      if (mode === 'fallback-view') {
        await loaded();
        assert.ok(requests.slice(start).some(([s]) => s.endsWith('/view')));
      } else {
        await p.waitForSelector('#bl-home > .status a,.fixed-tools .status a');
        assert.equal(media.length, before);
        if (['wrong', 'verify', 'login', 'paid', 'interactive'].includes(mode))
          assert.equal(requests.length - start, 1);
      }
    }
    mode = '';
    for (const query of ['?p=99', '?cid=1001&p=2']) {
      await go(video + query);
      await p.waitForSelector('#bl-home > .status a');
      assert.equal(await p.locator('video').count(), 0);
    }
    assert.equal(coverRequests, 0);
    assert.equal(note, '');
    assert.deepEqual(errors, []);
    for (const [key, group] of [
      ['space', 'fixedSpace'],
      ['feed', 'fixedFeed'],
      ['home', 'home'],
      ['search', 'search'],
      ['history', 'history']
    ]) {
      await panel.uncheck('#' + key);
      await panel.waitForSelector('#enabled:enabled');
      const enabled = await rules();
      assert.ok(enabled.includes('fixed') && !enabled.includes(group));
      await panel.check('#' + key);
      await panel.waitForSelector('#enabled:enabled');
      assert.ok((await rules()).includes(group));
    }
    await panel.uncheck('#enabled');
    await panel.waitForSelector('#enabled:enabled');
    assert.deepEqual(await rules(), []);
    await panel.check('#enabled');
    await panel.waitForSelector('#enabled:enabled');
    for (const key of ['fixed', 'fixedFeed', 'fixedSpace']) assert.ok((await rules()).includes(key));
    await panel.uncheck('#fixed');
    await panel.waitForSelector('#enabled:enabled');
    assert.ok(!(await rules()).some((s) => s.startsWith('fixed')));
    await panel.check('#fixed');
    await panel.waitForSelector('#enabled:enabled');
    await panel.click('footer button');
    await panel.waitForSelector('#enabled:enabled');
    assert.ok(!(await rules()).some((s) => s.startsWith('fixed')));
    console.log(
      'Part identity, time, backup, quality, paused seek, danmaku, comments, read errors, opt-out and reset passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
