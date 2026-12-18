// Run with a disposable guest profile. Save only pixels and public page metadata.
const start = require('./start.cjs');
const fs = require('node:fs');
const path = require('node:path');
const role = process.argv[3];
const root = process.env.SCREEN_DIR;
if (!root || !['native', 'before', 'after'].includes(role)) throw Error('Use qa/screenshots.py');
const output = path.join(root, role);
fs.mkdirSync(output, { recursive: true });
const catalog = path.join(output, 'views.json');
const rows = fs.existsSync(catalog) ? JSON.parse(fs.readFileSync(catalog, 'utf8')) : {};
const pick = process.argv.slice(4);
const enabled = role !== 'native';
const www = 'https://www.bilibili.com/';
const search = 'https://search.bilibili.com/';
const show = search + 'all?keyword=守护解放西';
const ep = www + 'bangumi/play/ep8737067';
const series = www + 'bangumi/play/ss3389';
const movie = www + 'video/BV1mguiz9EzU/';
const focused = search + 'all?keyword=jepa';
const video = '.bpx-player-video-wrap video';
const results = enabled ? '#bl-home main article' : '.bili-video-card';
const views = [
  ['search', '综合搜索  守护解放西', show, results],
  ['episode-start', '纪录片  播放器加载初期', ep, '.plp-player', 'start', 1874],
  ['episode', '纪录片  传承季第 5 集', ep, video, 'player'],
  ['episode-details', '纪录片  简介与评论', ep, video, 'details'],
  ['episode-preview', '纪录片  试看分界', ep, video, 'preview'],
  ['episode-locked', '纪录片  悬停在会员区间', ep, video, 'locked'],
  ['episode-full', '纪录片  全屏进度条', ep, video, 'full'],
  ['episode-preview-narrow', '纪录片  窄窗口试看分界', ep, video, 'preview', 390],
  ['anime', '番剧  正片与选集', series, video, 'player'],
  ['anime-progress', '番剧  片头与片尾', series, video, 'preview'],
  ['video', '普通视频  播放与分 P', movie, video, 'player'],
  ['video-details', '普通视频  简介与评论', movie, video, 'details'],
  ['video-segments', '普通视频  悬停在口播区间', movie, video, 'markers'],
  ['search-anime', '综合搜索  番剧与电影', search + 'all?keyword=名侦探柯南', results],
  ['search-video', '视频搜索  时长筛选', search + 'video?keyword=音乐&order=click&duration=4', results],
  ['home', '首页推荐', www, enabled ? results : 'a.bili-video-card__image--link:visible'],
  [
    'space',
    '个人空间  视频投稿',
    'https://space.bilibili.com/946974/upload/video',
    '.bili-video-card,.bl-space-results article'
  ],
  ['popular', '热门视频', www + 'v/popular/all', '.popular-list,.video-card'],
  ['feed', '动态  访客视图', 'https://t.bilibili.com/', '.bili-dyn-list__item,.bili-dyn-home--visitor'],
  ['history', '历史记录  访客视图', www + 'history', '.history-record,.history-view .status a'],
  ['live', '直播首页', 'https://live.bilibili.com/', enabled ? '.bl-live main article' : '#app,.live-home'],
  [
    'live-room',
    '直播间  访客播放',
    'https://live.bilibili.com/23333830',
    enabled ? '.live-stage video' : '#live-player-ctnr video',
    'room'
  ],
  [
    'live-area',
    '直播分区  网游',
    'https://live.bilibili.com/p/eden/area-tags?parentAreaId=2&areaId=0',
    enabled ? '.bl-live main article' : '#app'
  ],
  ['search-narrow', '综合搜索  窄窗口', show, results, '', 390],
  ['episode-narrow', '纪录片  窄窗口', ep, video, 'player', 390],
  ['episode-wide', '纪录片  大屏幕', ep, video, 'player', 1920]
];
if (enabled) {
  views.push(
    ['popup', '扩展面板', '', '#enabled:enabled', 'popup', 336],
    ['settings', '设置  播放与音效', '', '#sound', 'sound'],
    ['settings-segments', '设置  片段标记与跳过', '', '#segments', 'segments'],
    ['settings-routes', '设置  播放线路', '', '#routes', 'routes'],
    ['settings-header', '设置  顶栏入口', '', '#header', 'header'],
    ['settings-recommend', '设置  推荐筛选', '', '#recommend', 'recommend'],
    ['settings-filters', '设置  评论与动态', '', '#filters', 'filters'],
    ['search-focus', '综合搜索  输入关键词', focused, results, 'input'],
    ['search-focus-narrow', '综合搜索  窄窗口输入', focused, results, 'input', 390],
    ['search-submit', '综合搜索  键盘选中搜索按钮', focused, results, 'submit'],
    ['video-search', '普通视频  输入与建议', movie, video, 'native-input'],
    ['episode-search', '纪录片  输入与建议', ep, video, 'native-input'],
    ['popular-search', '热门  输入与建议', www + 'v/popular/all', '#nav-searchform', 'native-input'],
    ['feed-search', '动态  输入与建议', 'https://t.bilibili.com/', '#nav-searchform', 'native-input'],
    [
      'space-search',
      '个人空间  输入与建议',
      'https://space.bilibili.com/946974/upload/video',
      '#nav-searchform',
      'native-input'
    ],
    ['home-menu', '首页  热门预览', www, results, 'popular-menu'],
    ['home-narrow', '首页  窄窗口推荐工具栏', www, results, 'home', 390],
    ['home-day', '首页  日间推荐工具栏', www, results, 'day'],
    ['home-suggestions', '首页  搜索联想', www, results, 'suggest'],
    ['home-suggestions-narrow', '首页  窄窗口搜索联想', www, results, 'suggest', 390],
    ['fixed-suggestions', '固定界面  首页搜索联想', www, results, 'suggest-fixed'],
    ['comments-standard', '评论  标准分栏', movie, video, 'standard'],
    ['comments-forum', '评论  怀旧论坛', movie, video, 'forum'],
    ['comments-compact', '评论  紧凑列表', movie, video, 'compact'],
    ['comments-reading', '评论  舒展阅读', movie, video, 'reading'],
    ['comments-pictures', '评论  怀旧论坛长评与配图', www + 'video/BV1J2CBzqEo8/', video, 'forum', 1600],
    ['comments-episode', '纪录片  怀旧论坛', ep, video, 'forum'],
    ['comments-narrow', '纪录片  怀旧论坛窄窗口', ep, video, 'forum', 390],
    ['comments-small', '纪录片  怀旧论坛 320 像素', ep, video, 'forum', 320],
    ['comments-day', '纪录片  怀旧论坛日间', ep, video, 'forum'],
    ['comments-gray', '纪录片  怀旧论坛灰度', ep, video, 'forum'],
    ['comments-no-face', '纪录片  怀旧论坛关闭头像', ep, video, 'forum'],
    ['video-editor', '普通视频  标记片段草稿', movie, video, 'editor'],
    ['search-picker', '综合搜索  展开长篇番剧选集', search + 'all?keyword=名侦探柯南', results, 'picker'],
    ['episode-day', '纪录片  日间模式', ep, video, 'day'],
    ['episode-gray', '纪录片  灰度模式', ep, video, 'gray'],
    ['search-day', '综合搜索  日间模式', show, results, 'day'],
    ['fixed-home', '固定界面  首页', www, results, 'fixed'],
    ['fixed-search', '固定界面  综合搜索', show, results, 'fixed'],
    ['fixed-video', '固定界面  普通视频', www + 'video/BV1qW4y1a7fU/?p=2', '.fixed-stage video', 'fixed'],
    ['fixed-popular', '固定界面  热门', www + 'v/popular/all', 'main article', 'fixed'],
    ['fixed-later', '固定界面  稍后再看（访客）', www + 'list/watchlater', '#bl-home > .status a', 'fixed'],
    ['fixed-feed', '固定界面  访客动态', 'https://t.bilibili.com/', '#bl-home > .status a', 'fixed'],
    [
      'fixed-space',
      '固定界面  空间投稿',
      'https://space.bilibili.com/946974/upload/video',
      'main article',
      'fixed'
    ],
    ['avatar-open', '账号菜单  悬停头像（本地样例）', movie, video, 'avatar'],
    ['avatar-close', '账号菜单  移到消息（本地样例）', movie, video, 'leave']
  );
}
(async () => {
  const ctx = await start(enabled);
  try {
    const p = ctx.pages()[0];
    const popup = enabled && (await ctx.newPage());
    if (popup) {
      await popup.goto(ctx.popupURL);
      await popup.waitForSelector('#enabled:enabled');
    }
    p.setDefaultTimeout(12000);
    const browser = ctx.browser().version();
    const version = enabled ? await popup.evaluate(() => chrome.runtime.getManifest().version) : '';
    let fixture = false;
    for (const [id, title, url, selector, mode, width = 1440] of views) {
      if (pick.length && !pick.includes(id)) continue;
      if (rows[id]?.state === 'ok' && !pick.length) continue;
      const height =
        width === 1874
          ? 1006
          : width === 1600
            ? 1100
            : width === 1920
              ? 1080
              : width === 390
                ? 844
                : width === 336
                  ? 620
                  : 900;
      const record = { title, url, width, height, browser, version, time: new Date().toISOString() };
      const comments = id.startsWith('comments-');
      try {
        if (popup) {
          await popup.locator('#fixed').setChecked(mode === 'fixed' || mode === 'suggest-fixed');
          await popup.waitForSelector('#enabled:enabled');
          const palette = comments ? id.slice('comments-'.length) : mode;
          const theme = ['day', 'gray'].includes(palette) ? palette : 'night';
          await popup.locator(`input[value="${theme}"]`).check();
          await popup.waitForSelector('#enabled:enabled');
          await popup.locator('#avatars').setChecked(comments && id !== 'comments-no-face');
          await popup.waitForSelector('#enabled:enabled');
          await popup.evaluate(
            (commentTheme) => chrome.storage.local.set({ commentTheme }),
            comments ? mode : 'standard'
          );
        }
        await p.bringToFront();
        await p.setViewportSize({ width, height });
        const settings = !url && mode !== 'popup';
        const target = url || (settings ? ctx.extensionURL + 'ui/settings/settings.html' : ctx.popupURL);
        if (['editor', 'picker'].includes(mode) && version === '1.9.0') {
          record.state = 'absent';
          continue;
        }
        if (await p.evaluate(() => !!document.fullscreenElement))
          await p.evaluate(() => document.exitFullscreen());
        if (id.startsWith('avatar-') && !fixture) {
          await require('./avatar-fixture.cjs')(p);
          fixture = true;
        }
        if (
          (!comments && !['details', 'preview', 'locked', 'full', 'markers'].includes(mode)) ||
          !p.url().startsWith(url)
        )
          await p.goto(target, {
            waitUntil: mode === 'start' ? 'commit' : 'domcontentloaded',
            timeout: 27000
          });
        else await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        if (settings) {
          const entry = p.locator(`[data-view="${mode}"]`);
          if (!(await entry.count())) {
            record.state = 'absent';
            continue;
          }
          await entry.click();
        }
        await p.waitForSelector(selector, { timeout: 11000 });
        if (mode === 'start') {
          const box = await p.locator('.plp-player').boundingBox();
          record.player = [box.x, box.y, box.width, box.height].map(Math.round);
        }
        if (mode === 'room')
          await p.waitForFunction((s) => document.querySelector(s)?.videoWidth > 0, selector);
        if (mode === 'picker') await p.locator('.show-more').first().click();
        if (selector === video || selector === '.fixed-stage video') {
          await p.waitForFunction((s) => document.querySelector(s)?.readyState >= 2, selector);
          await p
            .locator(selector)
            .first()
            .evaluate(
              (v, time) => {
                v.pause();
                if (v.duration > time) v.currentTime = time;
              },
              url === series ? 134 : url === ep ? 105 : 62
            );
          await p.waitForFunction((s) => {
            const v = document.querySelector(s);
            return v && !v.seeking && v.readyState >= 2;
          }, selector);
        }
        await p.mouse.move(2, 2);
        if (mode !== 'start') await p.waitForTimeout(enabled && selector !== video ? 860 : 1750);
        if (mode === 'input' || mode === 'submit') {
          const field = p.locator('#bl-home header input[type=search]');
          await field.fill('jepa');
          await field.press(mode === 'input' ? 'End' : 'Tab');
          await p.waitForSelector(
            `#bl-home header form ${mode === 'input' ? 'input' : 'button'}:focus-visible`
          );
          if (mode === 'input' && (await field.getAttribute('aria-controls')) === 'bl-search-suggestions')
            await p.locator('.bl-suggestions [role=option]').first().waitFor();
        }
        if (mode === 'native-input') {
          if (id === 'space-search')
            await p.locator('.bili-video-card,.bl-space-results article').first().waitFor({ timeout: 16000 });
          const field = p.locator('#nav-searchform input').first();
          await field.click();
          await field.fill('jepa');
          await p.waitForTimeout(500);
        }
        if (mode === 'popular-menu') {
          await p.locator('#bl-home nav').getByText('热门', { exact: true }).hover();
          await p.locator('.preview-row').first().waitFor();
          await p.waitForTimeout(580);
        }
        if (mode === 'suggest' || mode === 'suggest-fixed') {
          const field = p.locator('#bl-home header input[type=search]');
          await field.fill('守护解放');
          if ((await field.getAttribute('aria-controls')) === 'bl-search-suggestions') {
            const first = p.locator('.bl-suggestions [role=option]').first();
            await first.waitFor();
            await field.press('ArrowDown');
            await p.waitForSelector('.bl-suggestions [aria-selected=true]');
          }
          await p.waitForTimeout(300);
        }
        if (id.startsWith('avatar-')) {
          await p.locator('.header-avatar-wrap .header-entry-mini').first().hover();
          await p.locator('.avatar-popover').first().waitFor();
          await p.waitForTimeout(600);
          if (mode === 'leave') {
            const msg = await p
              .locator('.bili-header__bar .right-entry__item')
              .filter({ has: p.getByText('消息', { exact: true }) })
              .first()
              .boundingBox();
            await p.mouse.move(msg.x + msg.width * 0.75, msg.y + msg.height * 0.5);
            await p.waitForTimeout(740);
          }
        }
        if (comments) {
          await p
            .locator('bili-comments')
            .first()
            .evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
          const first = p.locator('bili-comment-renderer #body').first();
          await first.waitFor();
          await p.waitForTimeout(790);
          await first.evaluate((e) =>
            scrollTo({ top: scrollY + e.getBoundingClientRect().top - 100, behavior: 'instant' })
          );
          await p.waitForTimeout(420);
          const mini = p.locator('.bpx-player-container[data-screen=mini]');
          if (width < 600 && (await mini.isVisible())) {
            await p.getByText('小窗', { exact: true }).last().click();
            await mini.waitFor({ state: 'detached' });
            await p.mouse.move(2, 2);
            await p.waitForTimeout(350);
            record.miniClosed = true;
          }
          record.commentTheme = await p.evaluate(
            () => document.documentElement.dataset.blCommentTheme || 'standard'
          );
          if (role === 'after' && record.commentTheme !== mode) throw Error('Comment style unapplied');
        }
        if (['preview', 'locked', 'full', 'markers', 'editor'].includes(mode)) {
          await require('./guest.cjs')(p);
          await p.locator('.bl-skip').first().waitFor({ state: 'hidden', timeout: 7500 });
          const area = p.locator('.bpx-player-video-area').first();
          if (mode === 'full') {
            await area.locator('.bpx-player-ctrl-full').first().click({ force: true });
            await p.waitForFunction(() => !!document.fullscreenElement);
            await p.waitForTimeout(430);
          }
          const b = await area.boundingBox();
          await p.mouse.move(b.x + 45, b.y + b.height - (width < 600 ? 48 : 15));
          await p.waitForTimeout(350);
          if (mode === 'locked' || mode === 'markers') {
            const track = await area
              .locator('.bpx-player-progress-area .bpx-player-progress')
              .first()
              .boundingBox();
            await p.mouse.move(track.x + track.width * (mode === 'locked' ? 0.64 : 0.22), track.y + 2);
          }
          if (mode === 'editor') {
            await area.locator('.bl-segment-open').click();
            await area.locator('.bl-segment-add').click();
            await area.locator('.bl-segment-fields input').last().fill('01:18.000');
          }
          await p.waitForTimeout(310);
        }
        if (mode === 'details') {
          await p
            .locator('.player-left-components > .toolbar,.video-toolbar-container')
            .first()
            .evaluate((el) =>
              window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 95, behavior: 'instant' })
            );
          await p.waitForTimeout(1100);
        }
        if (settings) await p.evaluate(() => window.scrollTo(0, 0));
        record.scrollWidth = await p.evaluate(() => document.documentElement.scrollWidth);
        record.state = 'ok';
      } catch (error) {
        record.state = 'unavailable';
        console.log(role, id, error.name, String(error.message).split('\n')[0].slice(0, 80));
      } finally {
        if (record.state === 'ok') {
          if (!enabled) await require('./guest.cjs')(p).catch(() => {});
          const signIn = p.locator(
            '.bili-mini-mask:visible,.bili-mini-login:visible,.bili-mini-content:visible,iframe[src*="passport.bilibili.com"]:visible'
          );
          // A sign-in overlay can appear during screenshot encoding. Check
          // both sides of the capture before storing any bytes on disk.
          const take = async () => {
            if (await signIn.count()) return;
            const pixels =
              mode === 'popup'
                ? await p.locator('body').screenshot({ timeout: 12000 })
                : await p.screenshot({
                    timeout: 12000,
                    fullPage: ['segments', 'sound', 'filters'].includes(mode)
                  });
            if (!(await signIn.count())) return pixels;
          };
          const pixels = await take();
          if (!pixels) {
            record.state = 'unavailable';
          } else {
            record.file = role + '/' + id + '.png';
            fs.writeFileSync(path.join(root, record.file), pixels);
          }
        }
        if (rows[id]?.state === 'ok' && record.state === 'unavailable') {
          console.log(role, id, 'capture failed, previous image kept');
          process.exitCode = 1;
          continue;
        }
        rows[id] = record;
        fs.writeFileSync(catalog, JSON.stringify(rows, null, 2));
        console.log(role, id, record.state);
      }
    }
  } finally {
    await ctx.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
