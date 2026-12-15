// Supply inert documents here. live-online checks the actual DNR rules and HLS playback.
const assert = require('node:assert/strict');
const start = require('./start.cjs');
const home = 'https://live.bilibili.com/';
const room = home + '6?from=test';
const html = `<!doctype html><meta charset="utf-8"><title>测试标题 - 主播 - 哔哩哔哩直播</title>
<style>body{margin:0} .player-and-aside-area{position:relative} #aside-area-vm{position:absolute}
#head-info-vm,.link-navbar{display:flex;box-sizing:border-box} #fullscreen-container{position:absolute;inset:0}
.fullscreen-container-paddingbox{position:relative} video {width:100%;height:100%}</style>
<div class="live-room-app"><main class="app-content">
  <nav class="link-navbar"><div id="main-ctnr"><div id="left-part">直播</div></div>
  <div class="search-block"><input></div><div id="right-part"><button>登录</button></div></nav>
  <div class="app-body"><section class="player-and-aside-area">
    <div id="player-ctnr"><div id="head-info-vm"><div class="header-left">
      <span class="anchor-username">主播</span><button class="follow-ctnr">关注</button></div>
      <div class="header-center">活动</div></div>
      <div class="fullscreen-container-paddingbox"><div id="fullscreen-container"><div class="player-section">
      <div id="live-player-ctnr" class="normal"><video controls></video></div></div></div></div>
      <div id="gift-control-vm">礼物</div>
    </div>
    <div id="aside-area-vm"><div id="rank-list-vm">榜单</div><div id="chat-items">
      <div class="chat-item gift">礼物消息</div><div class="chat-item text">保留聊天</div></div>
      <div id="chat-control-panel-vm"><textarea></textarea></div></div>
  </section><div id="sections-vm">推荐</div></div></main></div>
  <div class="side-bar-popup-cntr">主播推荐</div><div id="verification">验证</div>`;
const card = (roomid, extra = {}) => ({
  roomid,
  uid: 100 + roomid,
  title: `直播 ${roomid}`,
  uname: '主播',
  area_v2_name: '知识',
  online: 42,
  ...extra
});
const stream = (qn, host = 'https://media.bilivideo.com') => ({
  g_qn_desc: [
    { qn: 400, desc: '超清' },
    { qn: 80, desc: '流畅' }
  ],
  stream: [
    {
      protocol_name: 'http_hls',
      format: ['ts', 'fmp4'].map((format_name) => ({
        format_name,
        codec: [
          {
            codec_name: 'avc',
            current_qn: qn,
            accept_qn: [400, 80],
            base_url: `/live/${format_name}-${qn}.m3u8`,
            url_info: [{ host, extra: '?test=1' }]
          }
        ]
      }))
    }
  ]
});
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      popup = await ctx.newPage();
    p.setDefaultTimeout(6000);
    await popup.goto(ctx.popupURL);
    await popup.waitForSelector('#enabled:enabled');
    await popup.evaluate(() => chrome.storage.local.set({ autoplay: false }));
    const rules = () => popup.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets());
    const set = async (key, value) => {
      await popup.setChecked('#' + key, value);
      await popup.waitForSelector('#enabled:enabled');
      assert.equal(await popup.isChecked('#' + key), value);
      await p.bringToFront();
    };
    assert.ok((await rules()).includes('live') && (await rules()).includes('livePlayer'));
    assert.ok(await popup.evaluate(() => document.body.offsetHeight <= 600));
    await p.bringToFront();
    const bad = [],
      errors = [],
      requests = [];
    let mode = '',
      native = false;
    ctx.on('weberror', (e) => errors.push(e.error().message));
    await p.route('**/*', async (r) => {
      const req = r.request(),
        u = new URL(req.url()),
        q = u.searchParams;
      if (req.resourceType() === 'document') {
        if (native || q.has('bl_original') || q.has('bl_chat'))
          return r.fulfill({ contentType: 'text/html', body: html });
        return r.fulfill({
          contentType: 'text/plain',
          body: '<unrelated-app><script>window.ran=true</script><img src="https://unrelated.example/"></unrelated-app>'
        });
      }
      if (req.method() !== 'GET' || u.hostname.endsWith('.example')) bad.push([req.method(), u.hostname]);
      if (u.hostname !== 'api.live.bilibili.com') return r.abort();
      const headers = {
        'access-control-allow-origin': new URL(home).origin,
        'access-control-allow-credentials': 'true'
      };
      const ok = (data) => r.fulfill({ headers, json: { code: 0, data } });
      const fail = () => r.fulfill({ headers, status: 503 });
      requests.push([u.pathname, Object.fromEntries(q)]);
      switch (u.pathname) {
        case '/room/v1/Area/getList':
          if (mode === 'no-areas') return fail();
          return ok([
            null,
            { id: 2, name: '网游', list: [{ id: 7, name: '策略' }] },
            { id: 9, name: '购物' }
          ]);
        case '/xlive/web-interface/v1/index/getListV2':
          if (mode === 'fail') return fail();
          if (mode === 'malformed') return ok({ list: [card('bad')] });
          if (q.get('page') === '2') return ok({ has_more: 0, list: [card(1), card(3), card(3)] });
          return ok({
            has_more: 1,
            my_idols: { list: [card(5), card(6, { live_status: '0' })] },
            recommend_room_list: [card(1, { cover: 'https://i0.hdslb.com/bfs/live/x.jpg' })],
            list: [
              null,
              card(1),
              card(2, { title: '<img src=x>', cover: 'https://unrelated.example/x.png' }),
              card(4, { is_ad: true }),
              card(7, { area_v2_name: '购物' }),
              card('0'),
              card([42])
            ]
          });
        case '/room/v3/area/getRoomList':
          return ok({ list: [card(10)], count: 1 });
        case '/xlive/web-room/v2/index/getRoomPlayInfo': {
          if (mode === 'fail') return fail();
          if (mode === 'verify') return ok({ v_voucher: 'required' });
          const data = {
            room_id: 100,
            short_id: 6,
            live_status: '1',
            playurl_info: {
              playurl: stream(
                Number(q.get('qn')),
                mode === 'foreign' ? 'https://unrelated.example' : undefined
              )
            }
          };
          if (mode === 'wrong') data.short_id = 9;
          if (mode === 'locked') data.is_locked = true;
          if (mode === 'preview') data.is_preview = 1;
          if (mode === 'offline') data.live_status = '0';
          if (mode === 'loop') data.live_status = 2;
          if (mode === 'drm')
            data.playurl_info.playurl.stream[0].format.forEach((f) => (f.codec[0].is_drm = true));
          if (mode === 'no-stream') delete data.playurl_info;
          return ok(data);
        }
        case '/room/v1/Room/get_info':
          return mode === 'no-meta'
            ? fail()
            : ok({ room_id: 100, title: '标题', uid: 71, area_name: '策略', parent_area_id: 2, area_id: 7 });
        case '/live_user/v1/Master/info':
          return ok({ info: { uid: 71, uname: '主播' } });
        default:
          bad.push(u.pathname);
          return r.abort();
      }
    });
    const widths = async () => {
      for (const width of [320, 390, 660, 980, 1080, 1440]) {
        await p.setViewportSize({ width, height: 900 });
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `Overflow at ${width}`
        );
      }
    };
    await p.goto(home);
    await p.waitForSelector('main[aria-busy=false] article');
    await p.waitForSelector('.live-areas a:nth-child(2)');
    assert.equal(await p.locator('video,iframe,script,pre,#bl-preview').count(), 0);
    assert.equal(await p.evaluate(() => window.ran), undefined);
    assert.equal(await p.locator('main article').count(), 2);
    assert.equal(await p.locator('.live-areas a').count(), 2);
    assert.equal(await p.locator('main img').count(), 1);
    assert.equal(await p.locator('main img').getAttribute('loading'), 'lazy');
    assert.equal(await p.locator('main article h3').last().textContent(), '<img src=x>');
    assert.equal(
      await p.locator('main article .meta a').first().getAttribute('href'),
      'https://space.bilibili.com/101'
    );
    await widths();
    await p.keyboard.press('j');
    assert.equal(await p.evaluate(() => document.activeElement.href), home + '1');
    await p.keyboard.press('/');
    assert.ok(await p.locator('header input:focus').count());
    assert.equal(await p.locator('form').getAttribute('action'), 'https://search.bilibili.com/live');
    const follow = p.getByRole('button', { name: '我的关注' });
    await follow.click();
    assert.deepEqual(await p.locator('main h3').allTextContents(), ['直播 5']);
    await follow.click();
    await p.getByRole('button', { name: '加载更多' }).click();
    await p.waitForSelector('main article:nth-child(3)');
    assert.equal(await p.locator('main article').count(), 3);
    for (mode of ['fail', 'malformed']) {
      await p.locator('.live-bar .refresh').click();
      await p.waitForSelector('.status button');
      assert.equal(await p.locator('main article').count(), 3);
    }
    mode = '';
    await p.locator('.status button').click();
    await p.waitForSelector('main[aria-busy=false]');
    assert.equal(await p.locator('main article').count(), 2);
    await p.locator('.live-bar .refresh').click();
    await p.waitForFunction(() => document.querySelector('main h3')?.textContent === '直播 3');
    await p.locator('.live-areas a').nth(1).click();
    await p.waitForSelector('.live-tabs select');
    await p.locator('.live-tabs select').selectOption('7');
    await p.waitForURL('**/*areaId=7');
    await p.waitForSelector('main article');
    await p.waitForFunction(() => document.querySelector('h1').textContent === '策略');
    assert.ok(
      requests.some(
        ([name, params]) =>
          name.endsWith('/getRoomList') && params.area_id === '7' && params.parent_area_id === '2'
      )
    );
    await widths();
    await set('ads', false);
    await p.goto(home);
    await p.waitForSelector('.live-areas a:nth-child(3)');
    await p.waitForSelector('main article:nth-child(3)');
    await set('ads', true);
    mode = 'no-areas';
    await p.reload();
    await p.waitForSelector('main article');
    console.log(
      'Inert home, category, following, filtering, keyboard, pagination, stale list and retry passed'
    );

    await set('livePlayer', false);
    assert.ok((await rules()).includes('live') && !(await rules()).includes('livePlayer'));
    native = true;
    mode = '';
    await p.fill('header input', '6');
    await p.press('header input', 'Enter');
    await p.waitForURL(home + '6');
    await p.waitForSelector('#bl-live-tools button');
    const chat = p.locator('#bl-live-tools button');
    const visible = [
      'video',
      '.follow-ctnr',
      '#right-part button',
      '.chat-item.text',
      'textarea',
      '#verification'
    ];
    const hidden = [
      '#gift-control-vm',
      '#rank-list-vm',
      '.side-bar-popup-cntr',
      '#sections-vm',
      '.chat-item.gift'
    ];
    for (const s of visible) assert.ok(await p.isVisible(s), s);
    for (const s of hidden) assert.ok(!(await p.isVisible(s)), s);
    assert.equal(await p.locator('.bl-room-title').textContent(), '测试标题');
    const before = await p.locator('#player-ctnr').boundingBox();
    await p.fill('textarea', '未发送的消息');
    await p.evaluate(() => (window.originalVideo = document.querySelector('video')));
    await chat.click();
    await p.waitForSelector('html[data-bl-no-chat]', { state: 'attached' });
    await popup.waitForFunction(async () => (await chrome.storage.local.get('liveChat')).liveChat === false);
    assert.ok((await p.locator('#player-ctnr').boundingBox()).width > before.width);
    assert.ok(!(await p.isVisible('#aside-area-vm')));
    await p.reload();
    await p.waitForSelector('#bl-live-tools [aria-expanded="false"]');
    await chat.click();
    await p.fill('textarea', '未发送的消息');
    await p.evaluate(() => {
      window.originalVideo = document.querySelector('video');
      const old = document.getElementById('head-info-vm');
      const replacement = old.cloneNode(true);
      replacement.querySelector('#bl-live-tools').remove();
      old.replaceWith(replacement);
      document.title = '新标题 - 哔哩哔哩直播';
    });
    await p.waitForSelector('#bl-live-tools button');
    await chat.click();
    await chat.click();
    assert.ok(await p.evaluate(() => document.querySelector('video') === window.originalVideo));
    assert.equal(await p.inputValue('textarea'), '未发送的消息');
    assert.equal(await p.locator('.bl-room-title').textContent(), '新标题');
    for (const theme of ['day', 'gray', 'night']) {
      await popup.evaluate((theme) => chrome.storage.local.set({ theme }), theme);
      await p.waitForSelector(`html[data-bl-theme=${theme}] #bl-live-tools`);
      await widths();
    }
    await set('live', false);
    await p.waitForSelector('#bl-live-tools', { state: 'detached' });
    for (const s of [...visible, ...hidden]) assert.ok(await p.isVisible(s), s);
    assert.equal(await p.locator('html[data-bl-theme]').count(), 0);
    assert.ok(!(await rules()).includes('live'));
    await set('live', true);
    native = false;
    await p.goto(room + '&bl_original=1');
    assert.equal(await p.locator('#bl-live-tools, html[data-bl-theme]').count(), 0);
    console.log(
      'Interactive controls, native video identity, chat memory, hydration, themes and opt-out passed'
    );

    await p.goto(room + '&bl_player=1#section');
    await p.waitForSelector('.live-meta a:first-child');
    assert.equal(await p.locator('.live-heading h1').textContent(), '标题');
    assert.equal(await p.locator('.live-top > a').getAttribute('href'), room + '&bl_chat=1#section');
    assert.equal(await p.locator('nav a:last-child').getAttribute('href'), room + '&bl_original=1#section');
    await widths();
    const src = (part) =>
      p.waitForFunction((part) => document.querySelector('video')?.src.includes(part), part);
    await src('fmp4-400');
    assert.ok(await p.locator('video').evaluate((v) => v.paused));
    await p.locator('.live-controls select').selectOption('80');
    await src('fmp4-80');
    assert.ok(await p.locator('video').evaluate((v) => v.paused));
    await p.locator('video').dispatchEvent('error');
    await src('ts-80');
    await p.locator('video').dispatchEvent('error');
    await p.waitForSelector('.live-slate button');
    await p.locator('.live-slate button').click();
    await src('fmp4-80');
    mode = 'fail';
    await p.getByRole('button', { name: '重新连接' }).click();
    await p.waitForSelector('.status button');
    await src('fmp4-80');
    await set('fixed', true);
    assert.ok((await rules()).includes('livePlayer'));
    assert.ok(await popup.isDisabled('#livePlayer'));
    await set('fixed', false);
    assert.ok(!(await rules()).includes('livePlayer'));
    await set('fixed', true);
    for (const [key, message] of Object.entries({
      fail: '暂时无法读取',
      verify: '完成验证',
      wrong: '无法确认直播间',
      locked: '请在原版直播间查看',
      preview: '请在原版直播间查看',
      offline: '暂未开播',
      loop: '正在轮播',
      foreign: '需要原站播放器',
      drm: '需要原站播放器',
      'no-stream': '需要原站播放器'
    })) {
      mode = key;
      await p.goto(room);
      await p.waitForSelector('.live-slate strong');
      assert.ok((await p.locator('.live-slate strong').innerText()).includes(message), key);
      assert.equal(await p.locator('video[src]').count(), 0);
      assert.ok(await p.isVisible('.live-slate a'));
    }
    mode = 'no-meta';
    await p.goto(room);
    await src('fmp4-400');
    await set('live', false);
    await p.waitForSelector('.live-slate strong');
    assert.equal(await p.locator('video[src]').count(), 0);
    assert.equal(p.url(), room);
    assert.ok(!(await rules()).some((id) => id === 'live' || id === 'livePlayer'));
    await set('live', true);
    await set('enabled', false);
    assert.ok(!(await rules()).some((id) => id === 'live' || id === 'livePlayer'));
    assert.deepEqual(bad, []);
    assert.deepEqual(errors, []);
    console.log('Short room ID, HLS selection, fallback, restrictions, errors and stop passed');
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
