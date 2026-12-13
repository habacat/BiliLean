const start = require('./start.cjs'),
  assert = require('node:assert/strict'),
  fs = require('node:fs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    await p.route('https://www.bilibili.com/video/**', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><style>body{width:950px;margin:auto}bili-comments{display:block}</style><div id="commentapp"><bili-comments></bili-comments></div>'
      })
    );
    await p.goto('https://www.bilibili.com/video/BV0000000000/', { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => {
      const root = document.querySelector('bili-comments').attachShadow({ mode: 'open' });
      root.innerHTML = '<div id="feed"></div>';
      customElements.define('bili-comments', class extends HTMLElement {});
      const feed = root.querySelector('#feed');
      for (let i = 0; i < 500; i++) {
        const t = document.createElement('bili-comment-thread-renderer');
        const c = document.createElement('bili-comment-renderer');
        t.attachShadow({ mode: 'open' }).append(c);
        c.attachShadow({ mode: 'open' }).innerHTML =
          '<div id="body"><div id="header">作者 ' +
          i +
          '</div><div id="main"><div id="content">' +
          '这是用于验证离屏排版的评论样本。'.repeat(12) +
          '</div><div id="footer">赞　回复</div></div></div>';
        feed.append(t);
      }
    });
    await p.waitForFunction(
      () => document.querySelector('bili-comments').shadowRoot.adoptedStyleSheets.length > 0,
      null,
      { timeout: 3500 }
    );
    const result = await p.evaluate(async () => {
      const root = document.querySelector('bili-comments').shadowRoot,
        feed = root.querySelector('#feed');
      const nodes = [...feed.children].map((t) =>
        t.shadowRoot.firstElementChild.shadowRoot.querySelector('#body')
      );
      const wait = () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))
        );
      const visible = () => nodes.filter((el) => el.checkVisibility({ contentVisibilityAuto: true })).length;
      const test = async (auto) => {
        const override = root.querySelector('style') || root.appendChild(document.createElement('style'));
        override.textContent = auto
          ? ''
          : 'bili-comment-thread-renderer{content-visibility:visible!important}';
        await wait();
        const count = visible();
        const t0 = performance.now();
        for (let i = 0; i < 12; i++) {
          feed.style.width = (i % 2 ? 890 : 950) + 'px';
          void feed.offsetHeight;
        }
        return { auto, count, ms: +(performance.now() - t0).toFixed(1) };
      };
      await wait();
      const decorated = () => nodes.filter((el) => el.getRootNode().adoptedStyleSheets.length > 0).length;
      const initial = decorated();
      const runs = [];
      for (const auto of [false, true, true, false, false, true]) runs.push(await test(auto));
      window.scrollTo(0, document.documentElement.scrollHeight);
      await wait();
      return {
        runs,
        initial,
        afterScroll: decorated(),
        lastDecorated: nodes.at(-1).getRootNode().adoptedStyleSheets.length > 0,
        last: nodes.at(-1).checkVisibility({ contentVisibilityAuto: true }),
        first: nodes[0].checkVisibility({ contentVisibilityAuto: true })
      };
    });
    console.log(result);
    fs.writeFileSync('.work/comments-perf13.json', JSON.stringify(result, null, 2));
    assert.ok(result.initial > 0 && result.initial < 50 && result.lastDecorated);
    assert.ok(result.runs.every((x) => (x.auto ? x.count < 50 : x.count === 500)));
    assert.ok(result.last && !result.first);
  } finally {
    await ctx.close();
  }
})();
