// Switch themes on already mounted Bilibili comments. Never post a reply,
// click a reaction or store the text of a real comment in the test log.
const assert = require('node:assert/strict');
const start = require('./start.cjs');
const nightInk = 'rgb(195, 198, 202)';

// Check actual shaped glyph runs in the site's shadow tree, including mixed
// Han/Latin text, punctuation and a link. No changes to the comment model.
async function checkForum(body, avatars, size) {
  const layout = await body.evaluate(async (e) => {
    const thread = e.getRootNode().host.getRootNode().host;
    const contents = thread.getRootNode().querySelector('#contents');
    const rich = e.querySelector('bili-rich-text').shadowRoot.querySelector('#contents');
    const date = e.querySelector('bili-comment-action-buttons-renderer').shadowRoot.querySelector('#pubdate');
    const name = e.querySelector('bili-comment-user-info').shadowRoot.querySelector('#user-name a');
    const pin = e.querySelector('#top');
    const rect = (el) => el.getBoundingClientRect();
    const sample = document.createElement('span');
    sample.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;width:max-content';
    const quote = document.createElement('blockquote');
    quote.style.cssText = 'position:absolute;visibility:hidden';
    quote.textContent = '引用';
    const link = document.createElement('a');
    link.textContent = 'iW77';
    quote.append(link);
    rich.append(sample, quote);
    try {
      const widths = [];
      for (const text of ['iiii', 'WWWW', '0110', '汉字', '，。', '中A3']) {
        sample.textContent = text;
        widths.push(rect(sample).width);
      }
      widths.push(rect(link).width);
      const bracket = getComputedStyle(quote, '::before');
      const transparent = [contents, thread, e, rich].every((el) => {
        const s = getComputedStyle(el);
        return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none';
      });
      const currentYear = new Date().getFullYear();
      const full = date.textContent.trim();
      const shortened = /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(full) && full.startsWith(currentYear + '-');
      const face = rect(e.querySelector('#user-avatar'));
      return {
        widths,
        transparent,
        colors: [
          ...[name, date, rich, sample, link].map((el) => getComputedStyle(el).color),
          bracket.borderLeftColor
        ],
        direct:
          getComputedStyle(thread, '::before').content === 'none' &&
          getComputedStyle(rich, '::before').content === 'none',
        bracket: [
          bracket.borderTopWidth,
          bracket.borderRightWidth,
          bracket.borderBottomWidth,
          bracket.borderLeftWidth,
          bracket.width
        ],
        pin:
          !pin ||
          (getComputedStyle(pin).whiteSpace === 'nowrap' &&
            getComputedStyle(pin).writingMode === 'horizontal-tb' &&
            rect(pin).width >= 2 * parseFloat(getComputedStyle(pin).fontSize) - 1 &&
            rect(pin).width > rect(pin).height),
        fullDate: shortened
          ? date.dataset.blFullDate === full &&
            !!date.title &&
            parseFloat(getComputedStyle(date).textIndent) < 0
          : !date.dataset.blFullDate,
        fonts: [name, date, rich, sample, link].map((el) => parseFloat(getComputedStyle(el).fontSize)),
        origin: [rect(name).left, rect(e.querySelector('#content')).left].map((x) =>
          Math.round(x - rect(e).left)
        ),
        portrait: [face.left - rect(e).left, face.top - rect(e).top, face.width, face.height].map(Math.round)
      };
    } finally {
      sample.remove();
      quote.remove();
    }
  });
  assert.ok(layout.direct && layout.transparent && layout.pin && layout.fullDate, JSON.stringify(layout));
  assert.deepEqual(layout.colors, Array(6).fill(nightInk));
  assert.deepEqual(layout.bracket, ['1px', '0px', '1px', '1px', '7px']);
  assert.deepEqual(layout.fonts, Array(5).fill(size));
  for (const width of layout.widths)
    assert.ok(Math.abs(width - size * 2) < 0.2, JSON.stringify(layout.widths));
  assert.deepEqual(layout.origin, avatars ? [94, 94] : [10, 10]);
  if (avatars) assert.deepEqual(layout.portrait, [10, 18, 48, 48]);
  console.log('Forum glyph runs', layout.widths.join(', '), 'pin and transparent background verified');
}

(async () => {
  const ctx = await start();
  try {
    const page = ctx.pages()[0];
    const options = await ctx.newPage();
    const errors = [];
    for (const p of [options, page]) {
      p.setDefaultTimeout(16000);
      p.on('pageerror', (e) => {
        if (/chrome-extension:/.test(e.stack)) errors.push(e.message);
      });
    }
    await options.goto(ctx.extensionURL + 'ui/settings/settings.html');
    await options.locator('#lines input').first().waitFor();
    const set = (data) => options.evaluate((data) => chrome.storage.local.set(data), data);
    await options.click('[data-view="sound"]');
    const interval = options.locator('#doubleClickDelay');
    assert.equal(await interval.inputValue(), '500');
    await interval.selectOption('650');
    for (const key of ['episodeRecommendations', 'episodeShare', 'episodeChannel']) {
      const flag = options.locator('#' + key);
      assert.equal(await flag.isChecked(), false);
      await flag.check();
      assert.equal(
        await options.evaluate(async (key) => (await chrome.storage.local.get(key))[key], key),
        true
      );
      await flag.uncheck();
    }
    await options.click('[data-view="filters"]');
    const radio = (name) => options.locator(`[name=commentTheme][value=${name}]`);
    assert.ok(await radio('standard').isChecked());
    await radio('forum').check();
    await options.reload();
    await options.locator('#lines input').first().waitFor();
    assert.ok(await radio('forum').isChecked());
    assert.equal(await interval.inputValue(), '650');
    await set({ commentTheme: 'invalid', doubleClickDelay: -1 });
    await options.waitForFunction(
      () =>
        document.querySelector('[name=commentTheme]:checked').value === 'standard' &&
        document.getElementById('doubleClickDelay').value === '500'
    );
    await options.click('[data-view="filters"]');
    for (const width of [320, 390, 760, 768, 1024]) {
      await options.setViewportSize({ width, height: 900 });
      assert.ok(
        await options.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `Settings overflow at ${width}`
      );
    }

    for (const [path, avatars] of [
      ['video/BV1J2CBzqEo8/', true],
      ['bangumi/play/ep8737067', false]
    ]) {
      await set({ avatars, commentTheme: 'standard' });
      await page.bringToFront();
      await page.goto('https://www.bilibili.com/' + path, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
      await page
        .locator('video')
        .first()
        .evaluate((v) => v.pause());
      await page
        .locator('bili-comments')
        .first()
        .evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
      const body = page.locator('bili-comment-renderer #body').first();
      await body.waitFor();
      await page.waitForTimeout(900);
      const original = await body.elementHandle();
      const check = async () =>
        original.evaluate((e) => {
          const q = (s) => e.querySelector(s);
          const info = q('bili-comment-user-info').shadowRoot;
          const actions = q('bili-comment-action-buttons-renderer').shadowRoot;
          const date = actions.querySelector('#pubdate');
          const rect = (el) => el.getBoundingClientRect();
          const visible = (el) => !!el?.getClientRects().length;
          const name = info.querySelector('#user-name a');
          const content = q('#content');
          const thread = e.getRootNode().host.getRootNode().host.shadowRoot;
          const replies = thread.querySelector('bili-comment-replies-renderer')?.shadowRoot;
          const texts = [
            name.textContent,
            name.href,
            date.textContent,
            date.dataset.blRegion,
            actions.querySelector('#count')?.textContent,
            q('#top')?.textContent,
            q('bili-rich-text')?.shadowRoot.textContent,
            q('bili-comment-pictures-renderer')?.shadowRoot.querySelectorAll('img').length,
            ...Array.from(
              replies?.querySelectorAll('bili-comment-reply-renderer') || [],
              (r) => r.shadowRoot.querySelector('bili-rich-text')?.shadowRoot.textContent
            )
          ];
          return {
            texts,
            connected: e.isConnected,
            avatar: visible(q('#user-avatar')),
            up: visible(info.querySelector('#user-up')),
            controls: ['#like button', '#reply button', '#dislike button', '#pubdate'].map((s) =>
              visible(actions.querySelector(s))
            ),
            sameLine: Math.abs(rect(name).top - rect(date).top) < 10,
            above: rect(date).bottom <= rect(content).top + 1,
            font: parseFloat(getComputedStyle(content).fontSize),
            height: rect(e).height,
            replyBorder: replies?.querySelector('#expander-contents')
              ? getComputedStyle(replies.querySelector('#expander-contents')).borderLeftWidth
              : '0px',
            sheets: e.getRootNode().adoptedStyleSheets.length,
            overflow: rect(actions.querySelector('#reply')).right > rect(e).right + 1
          };
        });
      const base = await check();
      assert.ok(base.connected && base.texts[0] && base.texts[2] && base.texts[6]);
      for (const key of ['forum', 'reading', 'compact', 'standard']) {
        await radio(key).check();
        await page.bringToFront();
        await page.waitForSelector(`html[data-bl-comment-theme=${key}]`, { state: 'attached' });
        await page.waitForTimeout(250);
        const result = await check();
        console.log(path, key, result.font, result.height, result.sameLine, result.avatar);
        assert.ok(result.connected && !result.overflow);
        assert.equal(result.avatar, avatars);
        assert.equal(result.replyBorder, '0px');
        assert.equal(result.up, base.up);
        assert.equal(result.sheets, base.sheets);
        assert.deepEqual(result.controls, [true, true, true, true]);
        assert.ok(
          JSON.stringify(result.texts) === JSON.stringify(base.texts),
          'The text, metadata, picture or replies changed'
        );
        if (key === 'forum') {
          assert.ok(result.sameLine && result.above);
          assert.equal(result.font, base.font);
          await checkForum(original, avatars, base.font);
        }
        if (key === 'compact') assert.ok(result.height < base.height);
        if (key === 'reading') assert.ok(result.font > base.font);
        if (key === 'standard') assert.equal(result.height, base.height);
      }
      if (!avatars) {
        await options.evaluate(() => chrome.storage.local.remove('avatars'));
        assert.equal((await check()).avatar, false);
        const face = body.locator('#user-avatar');
        await set({ commentTheme: 'forum' });
        await face.waitFor();
        await page.waitForFunction(
          (el) => el.querySelector('bili-avatar')?.shadowRoot.querySelector('picture img')?.naturalWidth > 1,
          original
        );
        await set({ commentTheme: 'reading' });
        await face.waitFor({ state: 'hidden' });
        await set({ commentTheme: 'forum' });
        await face.waitFor();
        await checkForum(original, true, base.font);
        const reply = page.locator('bili-comment-reply-renderer #body').first();
        await reply.waitFor();
        assert.deepEqual(
          await reply.evaluate((el) => {
            const s = getComputedStyle(el, '::before');
            const text = el.querySelector('bili-rich-text')?.shadowRoot.querySelector('#contents');
            return [
              s.borderTopWidth,
              s.borderRightWidth,
              s.borderBottomWidth,
              s.borderLeftWidth,
              s.width,
              getComputedStyle(text).fontSize,
              getComputedStyle(text).color,
              s.borderLeftColor
            ];
          }),
          ['1px', '0px', '1px', '1px', '7px', '14px', nightInk, nightInk]
        );
        for (const theme of ['night', 'day', 'gray']) {
          await set({ theme, commentTheme: 'forum' });
          await page.waitForSelector(`html[data-bl-theme=${theme}][data-bl-comment-theme=forum]`, {
            state: 'attached'
          });
          for (const width of [390, 320]) {
            await page.setViewportSize({ width, height: 850 });
            await page.waitForTimeout(250);
            assert.equal((await check()).overflow, false);
            const result = await body.evaluate((el) => {
              const rich = el.querySelector('bili-rich-text').shadowRoot.querySelector('#contents');
              const link = rich.querySelector('a[data-type="link"]:last-child');
              const pin = el.querySelector('#top');
              const dock = document.querySelector('[class*="navTools_floatNav"]');
              const r = (e) => e.getBoundingClientRect();
              const contents = el
                .getRootNode()
                .host.getRootNode()
                .host.getRootNode()
                .querySelector('#contents');
              return {
                singleLine: !!pin && r(pin).width > r(pin).height && r(pin).width >= 25,
                transparent: getComputedStyle(contents).backgroundColor === 'rgba(0, 0, 0, 0)',
                link:
                  !link ||
                  (getComputedStyle(link, '::before').borderTopWidth === '1px' &&
                    r(link).right <= r(el).right + 1),
                clear: !dock || !r(dock).width || r(el.querySelector('#content')).right <= r(dock).left,
                size: getComputedStyle(rich).fontSize,
                ink: getComputedStyle(rich).color,
                fits: document.documentElement.scrollWidth <= innerWidth
              };
            });
            assert.deepEqual(result, {
              singleLine: true,
              transparent: true,
              link: true,
              clear: true,
              size: '15px',
              ink: theme === 'day' ? 'rgb(32, 36, 37)' : nightInk,
              fits: true
            });
          }
        }
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
