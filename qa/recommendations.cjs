const start = require('./start.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const home = 'https://www.bilibili.com/';
const out = path.dirname(process.env.REPORT || '.work/report.json');
const item = (id, title, uid, author, seconds, views, tag = '') => `
<div class="bili-video-card"><h3><a href="/video/BV${id}/">${title}</a></h3>
<a class="bili-video-card__info--owner" href="https://space.bilibili.com/${uid}/">
<span class="bili-video-card__info--author">${author}</span></a>
<span class="bili-video-card__info--tag">${tag}</span>
<span class="bili-video-card__stats__duration">${seconds}</span>
<span class="bili-video-card__stats--text">${views}</span>
<div class="bili-video-card__cover"><img src="https://i0.hdslb.com/bfs/archive/${id}.jpg"></div></div>`;
const initial = [
  item(1, '短片', 11, '小张', '00:59', '1.2万'),
  item(2, '刚好达标', 12, '老陈', '01:00', '1万'),
  item(3, '长视频', 13, '长片', '01:15:30', '1.1亿'),
  item(4, '字段缺失', 14, '老陈', '', ''),
  item(5, '赞助 ＡＢＣ', 15, '短剧', '13:20', '2万', '已关注'),
  item(6, '按 UID', 16, '小周', '31:00', '2万'),
  item(7, '按名字', 17, '小明', '31:00', '2万'),
  item(8, '关注的作者', 18, '小李', '00:40', '100', '已关注'),
  item(9, '少一次', 19, '小王', '01:01', '9,999'),
  item(10, '相似昵称', 20, '小明同学', '01:01', '10,000'),
  item(11, '已改名', 12, '老陈的新名字', '12:30', '3万'),
  item(12, '时间不可识别', 22, '另一个人', '1:61', '未知')
];
const html = (list) => '<html><body>' + list.join('') + '</body></html>';
const player = home + 'video/BV0000000001/';
const sidebar = Array.from(
  { length: 17 },
  (_, i) => `<div class="video-page-card-small">
  <a href="/video/BV${i}/"><span class="title">视频 ${i}</span></a>
  <div class="upname"><a href="https://space.bilibili.com/${100 + i}/"><span class="name">作者 ${i}</span></a></div>
  <div class="playinfo"><svg class="play"></svg>${i ? '3.2万' : '99'}<svg class="dm"></svg>11111</div></div>`
).join('');

(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      worker = ctx.serviceWorkers()[0],
      errors = [];
    p.setDefaultTimeout(5500);
    ctx.on('weberror', (e) => errors.push(e.error().message));
    let feed = initial,
      calls = 0,
      covers = [];
    await ctx.route('https://**/*', (r) => {
      const url = new URL(r.request().url());
      if (url.href === home) {
        calls++;
        return feed
          ? r.fulfill({ contentType: 'text/plain; charset=utf-8', body: html(feed) })
          : r.fulfill({ status: 503 });
      }
      if (url.href === player)
        return r.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: `<div class="recommend-list-v1"><div class="rec-list">${sidebar}</div><div class="rec-footer">加载</div></div>`
        });
      if (url.hostname === 'i0.hdslb.com') covers.push(url.pathname.split('/').pop());
      return r.abort();
    });
    const set = (values) => worker.evaluate((values) => chrome.storage.local.set(values), values);
    const titles = () => p.locator('main h3').allTextContents();
    const count = (n) => p.waitForFunction((n) => document.querySelectorAll('main article').length === n, n);
    const rules = {
      minSeconds: 60,
      minViews: 10000,
      authors: 'UID:16\n小明',
      titles: 'abc',
      keepFollowed: true,
      related: false
    };
    await set({ feedRules: rules });
    await p.goto(home);
    await count(7);
    assert.deepEqual(await titles(), [
      '刚好达标',
      '长视频',
      '字段缺失',
      '关注的作者',
      '相似昵称',
      '已改名',
      '时间不可识别'
    ]);
    assert.equal(calls, 1);
    assert.ok(!['1.jpg', '5.jpg', '6.jpg', '7.jpg', '9.jpg'].some((name) => covers.includes(name)));
    const kept = await p.locator('article').first().elementHandle();
    await p.click('.feed-reveal');
    await count(12);
    await p.click('.feed-reveal');
    assert.ok(await kept.evaluate((el) => el === document.querySelector('main article')));
    assert.match(await p.locator('.feed-summary').innerText(), /显示这 5 条/);
    await p.locator('article').first().hover();
    await p.locator('.mute-creator').first().click();
    await count(5);
    assert.ok((await titles()).includes('字段缺失'));
    await p.click('.feed-notice button');
    await count(7);
    await p.locator('article').first().hover();
    await p.locator('.mute-creator').first().click();
    await count(5);
    const created = ctx.waitForEvent('page');
    await p.click('.feed-settings');
    const settings = await created;
    settings.setDefaultTimeout(5000);
    await settings.waitForSelector('#recommend:visible');
    assert.equal(await settings.inputValue('#feed-authors'), rules.authors);
    await settings.fill('#feed-titles', '临时编辑');
    await settings.click('#muted-list button');
    await count(7);
    assert.equal(await settings.inputValue('#feed-titles'), '临时编辑');
    await settings.fill('#feed-titles', 'a'.repeat(129));
    await settings.click('#feed-form .primary');
    assert.match(await settings.innerText('#feed-validation'), /128/);
    await settings.fill('#feed-titles', 'abc');
    await settings.uncheck('[name=keepFollowed]');
    await settings.click('#feed-form .primary');
    await count(6);
    for (const width of [1440, 760, 360]) {
      await settings.setViewportSize({ width, height: 850 });
      assert.ok(await settings.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await settings.screenshot({ path: path.join(out, 'filter-' + width + '.png'), fullPage: true });
    }
    await settings.fill(
      '#feed-titles',
      initial.map((v) => v.match(/<a href="\/video\/[^"]+">([^<]+)/)[1]).join('\n')
    );
    await settings.click('#feed-form .primary');
    await count(0);
    assert.match(await p.innerText('.feed-summary'), /全部已隐藏/);
    await p.click('.feed-reveal');
    await count(12);
    await settings.click('#clear-feed');
    await settings.click('#feed-form .primary');
    await p.waitForSelector('.feed-summary', { state: 'hidden' });
    assert.equal(calls, 1);
    const other = await ctx.newPage();
    await other.goto(home);
    await other.waitForSelector('main article');
    // Enter activates a focused button even in a keyboard-only or background tab.
    await Promise.all([
      p.getByRole('button', { name: '隐藏 小张 的推荐' }).press('Enter'),
      other.getByRole('button', { name: '隐藏 长片 的推荐' }).press('Enter')
    ]);
    await settings.waitForFunction(() => document.querySelectorAll('#muted-list button').length === 2);
    assert.deepEqual(
      await worker.evaluate(async () =>
        (await chrome.storage.local.get('mutedCreators')).mutedCreators.map((v) => v.uid).sort()
      ),
      ['11', '13']
    );
    await count(10);
    await other.waitForFunction(() => document.querySelectorAll('main article').length === 10);
    await other.close();
    await settings.locator('#muted-list button').first().click();
    await settings.waitForFunction(() => document.querySelectorAll('#muted-list button').length === 1);
    await settings.locator('#muted-list button').click();
    await count(12);
    calls = 0;
    await p.bringToFront();
    await p.mouse.move(0, 0);
    await p.evaluate(() => document.activeElement.blur());
    const focused = () => p.evaluate(() => document.activeElement.querySelector('h3')?.textContent);
    await p.keyboard.press('j');
    assert.equal(await focused(), '短片');
    await p.keyboard.press('ArrowDown');
    assert.equal(await focused(), '按 UID');
    await p.keyboard.press('ArrowRight');
    assert.equal(await focused(), '按名字');
    await p.keyboard.press('k');
    assert.equal(await focused(), '按 UID');
    await p.keyboard.press('/');
    await p.keyboard.type('jk/');
    assert.equal(await p.inputValue('header input'), 'jk/');
    await p.selectOption('#bl-layout', 'focus');
    await p.locator('article > a').first().focus();
    await p.keyboard.press('ArrowRight');
    assert.equal(await focused(), '刚好达标');
    await p.keyboard.press('ArrowLeft');
    assert.equal(await focused(), '短片');
    await set({ keys: false });
    await p.waitForTimeout(90);
    await p.keyboard.press('j');
    assert.equal(await focused(), '短片');
    console.log(
      'Rule boundaries, missing data, exact UID, title normalization, undo, settings and keyboard passed'
    );
    const refresh = p.locator('.recommend-bar .refresh'),
      back = p.locator('.feed-back');
    feed = [item(77, '新推荐', 12, '作者', '03:45', '8万')];
    await refresh.click();
    await count(1);
    await back.click();
    await count(12);
    assert.equal(await back.innerText(), '回到新一批');
    await back.click();
    await count(1);
    assert.equal(calls, 1);
    feed = null;
    await refresh.click();
    await p.waitForFunction(() => document.querySelector('.status').textContent.includes('暂不可用'));
    await back.click();
    await count(12);
    assert.equal(calls, 2);
    await set({ feedRules: rules });
    await count(7);
    await p.locator('#bl-layout').focus();
    for (const selector of ['#bl-layout', '#bl-batches', '.feed-settings', '.feed-back', '.refresh']) {
      const tool = p.locator('.feed-tools ' + selector);
      assert.ok(
        await tool.evaluate(
          (e) => e.matches(':focus-visible') && parseFloat(getComputedStyle(e).outlineWidth) >= 2
        ),
        `Missing keyboard focus on ${selector}`
      );
      await p.keyboard.press('Tab');
    }
    for (const width of [1440, 1024, 980, 641, 540, 521, 460, 421, 390, 386, 361, 320]) {
      await p.setViewportSize({ width, height: 800 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const geometry = await p.locator('.recommend-bar').evaluate((bar) => {
        const tools = [...bar.querySelector('.feed-tools').children].filter((e) => !e.hidden);
        const devices = [...bar.querySelectorAll('.device-switch button')];
        const aligned = (items) => {
          const boxes = items.map((el) => el.getBoundingClientRect());
          return boxes.every(
            (b, i) =>
              b.height === boxes[0].height && b.top === boxes[0].top && (!i || b.left >= boxes[i - 1].right)
          );
        };
        return {
          aligned: aligned(tools) && aligned(devices),
          count: tools.length,
          flat: tools.every((el) => {
            const style = getComputedStyle(el.querySelector('select') || el);
            return style.borderWidth === '0px' && style.boxShadow === 'none';
          })
        };
      });
      assert.deepEqual(
        geometry,
        { aligned: true, count: 5, flat: true },
        `Inconsistent home controls at ${width}`
      );
    }
    await worker.evaluate(() => {
      globalThis.fetch = async () =>
        Response.json({
          code: 0,
          data: {
            items: [
              {
                goto: 'av',
                param: 1,
                title: '关注',
                top_rcmd_reason: '新关注',
                player_args: { duration: 30 },
                cover_left_text_1: '10观看'
              },
              { goto: 'av', param: 2, title: '时长', player_args: { duration: 59 } },
              {
                goto: 'av',
                param: 3,
                title: '播放',
                cover_left_text_1: '15:30',
                cover_left_text_2: '9999次播放'
              },
              { goto: 'av', param: 4, title: '作者', args: { up_id: 16, up_name: '小周' } },
              { goto: 'av', param: 5, title: '保留', cover_left_icon_1: 1, cover_left_text_1: '1.1万' }
            ]
          }
        });
    });
    await p.click('.device-switch [data-device=ipad]');
    await p.waitForSelector('main[data-device=ipad]');
    assert.deepEqual(await titles(), ['关注', '保留']);
    assert.equal(await back.isVisible(), false);
    await p.click('.device-switch [data-device=web]');
    await count(7);
    await back.click();
    await count(1);
    assert.equal(calls, 2);
    const watch = await ctx.newPage();
    await watch.goto(player);
    await watch.waitForSelector('.bl-more-videos', { timeout: 5000 });
    assert.equal(await watch.locator('[data-bl-filtered]').count(), 0);
    await set({ feedRules: { ...rules, related: true, authors: '101', titles: '视频 2' } });
    const hidden = (n) =>
      watch.waitForFunction((n) => document.querySelectorAll('[data-bl-filtered]').length === n, n, {
        timeout: 4000
      });
    await hidden(3);
    await watch.evaluate(() =>
      document
        .querySelectorAll('.video-page-card-small')[3]
        .insertAdjacentHTML('beforeend', '<span class="duration">00:40</span>')
    );
    await hidden(4);
    const visible = watch.locator('.video-page-card-small:visible');
    assert.equal(await visible.count(), 12);
    await visible.first().locator('.title').waitFor({ state: 'visible' });
    assert.equal(await visible.first().locator('.title').textContent(), '视频 4');
    assert.match(await watch.innerText('.bl-more-videos'), /其余 1 个/);
    await watch.click('.bl-reveal-videos');
    assert.equal(await visible.count(), 17);
    await watch.click('.bl-reveal-videos');
    await hidden(4);
    await watch.evaluate(() => {
      document.querySelector('.duration').firstChild.data = '10:00';
      document.querySelectorAll('.title')[2].textContent = '替换卡片';
      document.querySelectorAll('.upname a')[1].href = 'https://space.bilibili.com/99';
    });
    await hidden(1);
    await set({ feedRules: { ...rules, related: false } });
    await hidden(0);
    assert.equal(await watch.locator('.bl-reveal-videos').count(), 0);
    assert.equal(await visible.count(), 12);
    assert.deepEqual(errors, []);
    console.log(
      'Per-source undo, failed refresh recovery, mobile fields, sidebar hydration and recycled cards passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
