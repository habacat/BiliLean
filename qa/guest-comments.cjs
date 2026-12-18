// Compare visible threads to the site's own response in an empty profile.
// Do not log authors, reply text or request parameters.
const assert = require('node:assert/strict');
const start = require('./start.cjs');
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    const w = ctx.serviceWorkers()[0];
    p.setDefaultTimeout(14500);
    const errors = [];
    p.on('pageerror', (e) => {
      if (/chrome-extension:|lit-html|bili-comments\.js/.test(e.stack)) errors.push(e.message);
    });
    const response = () => p.waitForResponse((r) => new URL(r.url()).pathname === '/x/v2/reply/wbi/main');
    const check = async (result) => {
      const data = (await result.json()).data;
      const ids = [...new Set([...(data.top_replies || []), ...data.replies].map((r) => r.rpid_str))];
      await p.waitForFunction((ids) => {
        const root = document.querySelector('bili-comments').shadowRoot;
        const threads = [...root.querySelectorAll('#feed > bili-comment-thread-renderer')];
        return (
          threads.length === ids.length &&
          ids.every((id) =>
            threads.some((t) => t.data.rpid_str === id && t.getBoundingClientRect().height > 0)
          )
        );
      }, ids);
      const view = await p.evaluate(() => {
        const root = document.querySelector('bili-comments').shadowRoot;
        const threads = [...root.querySelectorAll('#feed > bili-comment-thread-renderer')];
        return {
          mask: root.querySelector('#limit-mask')?.offsetHeight,
          loaded: threads.length,
          extra: threads.filter((t) => t.hasAttribute('data-bl-guest-reply')).length,
          publicOnly: threads.every((t) => String(t.data.oid) === String(root.host.oid)),
          guest: !!document.querySelector('.header-avatar-unlogin-wrap'),
          sort: root.host.mode
        };
      });
      console.log('Guest threads', view);
      assert.equal(view.mask, 0);
      assert.equal(view.loaded, ids.length);
      assert.ok(view.extra > 0 && view.publicOnly && view.guest);
    };
    for (const path of ['video/BV1mguiz9EzU/', 'bangumi/play/ep8737067']) {
      const first = response();
      await p.goto('https://www.bilibili.com/' + path, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await p
        .locator('bili-comments')
        .first()
        .evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await p.locator('bili-comment-renderer #body').first().waitFor();
      await p.waitForTimeout(750);
      const initial = await first;
      await check(initial);
      const newer = p
        .locator('bili-comments-header-renderer #sort-actions')
        .getByText('最新', { exact: true })
        .first();
      if (await newer.isVisible()) {
        // In guest mode the site may request sign-in instead of returning
        // a time-sorted page. In that case the original rows must remain.
        await p.evaluate(() => {
          window.sortLoginRequested = false;
          const observer = new MutationObserver((records) => {
            if (
              records.some((r) =>
                Array.from(r.addedNodes).some((e) => e.classList?.contains('bili-mini-mask'))
              )
            ) {
              window.sortLoginRequested = true;
              observer.disconnect();
            }
          });
          observer.observe(document.body, { childList: true });
        });
        let changed;
        const sorted = (r) => {
          if (new URL(r.url()).pathname === '/x/v2/reply/wbi/main') changed = r;
        };
        p.on('response', sorted);
        await newer.click();
        await p.waitForFunction(
          () => window.sortLoginRequested || document.querySelector('bili-comments')?.mode !== 3
        );
        if (!changed && !(await p.evaluate(() => window.sortLoginRequested))) changed = await response();
        p.off('response', sorted);
        if (!changed) {
          assert.ok(await p.evaluate(() => window.sortLoginRequested));
          console.log('Site requested login for sorting, guest preview retained');
        }
        await check(changed || initial);
      }
    }
    await w.evaluate(() => chrome.storage.local.set({ enabled: false }));
    await p.locator('bili-comments #limit-mask').waitFor();
    assert.equal(await p.locator('bili-comments [data-bl-guest-reply]').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
