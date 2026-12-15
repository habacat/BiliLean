const assert = require('node:assert/strict');
const start = require('./start.cjs');

// Hold individual responses until the preceding paint has been verified.
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0],
      worker = ctx.serviceWorkers()[0];
    p.setDefaultTimeout(5000);
    const home = 'https://www.bilibili.com/';
    const html = (id) =>
      `<html><body><article><a href="/video/BV${id}/"><h3>${id}</h3></a></article></body></html>`;
    const api = (...ids) => ({
      headers: {
        'access-control-allow-origin': home.slice(0, -1),
        'access-control-allow-credentials': 'true'
      },
      json: { code: 0, data: { item: ids.map((id) => ({ goto: 'av', bvid: 'BV' + id, title: id })) } }
    });
    let hold = false;
    const pending = new Map();
    await p.route('**/*', async (r) => {
      const url = new URL(r.request().url());
      const index = url.href === home ? 1 : Number(url.searchParams.get('fresh_idx'));
      if (!index) return r.abort();
      if (hold) {
        pending.set(index, r);
        return;
      }
      return r.fulfill(index === 1 ? { contentType: 'text/plain', body: html('old') } : api('old' + index));
    });
    const grid = p.locator('main');
    const ready = () => p.waitForSelector('main[aria-busy=false]');
    const titles = () => grid.locator('article h3').allTextContents();
    const refresh = p.locator('.recommend-bar .refresh');
    const release = async (index, response) => {
      const r = pending.get(index);
      assert.ok(r, 'missing desktop request ' + index);
      pending.delete(index);
      await r.fulfill(response);
    };
    async function refreshAll() {
      const sent = [home, /fresh_idx=2&/, /fresh_idx=3&/].map((url) => p.waitForRequest(url));
      await refresh.click();
      await Promise.all(sent);
      await p.waitForFunction(() => document.querySelector('main').getAttribute('aria-busy') === 'true');
      assert.equal(pending.size, 3);
    }
    await p.goto(home);
    await p.selectOption('#bl-batches', '3');
    await ready();
    assert.equal((await titles()).length, 3);
    hold = true;
    await refreshAll();
    assert.equal((await titles())[0], 'old');
    await release(3, api('fast'));
    await p.waitForSelector('main[data-batches="1"][aria-busy=true] article');
    assert.deepEqual(await titles(), ['fast']);
    assert.ok(await refresh.isEnabled());
    const first = await grid.locator('article').first().elementHandle();
    await release(2, api('fast', 'next'));
    await p.waitForSelector('main[data-batches="2"][aria-busy=true]');
    assert.deepEqual(await titles(), ['fast', 'next']);
    await release(1, { contentType: 'text/html', body: html('slow') });
    await ready();
    assert.deepEqual(await titles(), ['fast', 'next', 'slow']);
    assert.ok(await first.evaluate((el) => el === document.querySelector('main article')));
    console.log('Desktop first paint before two held responses, append order and deduplication passed');
    await refreshAll();
    await release(2, api('superseded'));
    await p.waitForSelector('main[data-batches="1"][aria-busy=true]');
    const interrupted = [...pending.values()];
    pending.clear();
    await refreshAll();
    await release(1, { contentType: 'text/html', body: html('partial') });
    await p.waitForSelector('main[data-batches="1"][aria-busy=true]');
    await Promise.all(interrupted.map((r) => r.fulfill(api('stale'))));
    await release(2, { status: 503 });
    await release(3, api('third'));
    await ready();
    assert.deepEqual(await titles(), ['partial', 'third']);
    assert.match(await p.locator('.status').innerText(), /仅加载 2 批/);
    const retry = p.waitForRequest(/fresh_idx=2&/);
    await p.click('.device-switch [data-device=web]');
    await retry;
    await release(2, api('retry'));
    await ready();
    assert.deepEqual(await titles(), ['partial', 'third', 'retry']);
    console.log('Partial failure retained both completed responses and retried only the gap');
    await worker.evaluate(() => {
      const original = globalThis.fetch;
      globalThis.fetch = (input, options) => {
        const url = new URL(input);
        if (url.host !== 'app.bilibili.com') return original(input, options);
        const first = url.searchParams.get('pull') === '1';
        return new Promise((resolve) => {
          const release = () =>
            resolve(
              Response.json({
                code: 0,
                data: {
                  items: [
                    {
                      goto: 'av',
                      param: first ? 42 : 43,
                      title: first ? 'phone' : 'late',
                      idx: first ? 100 : 0
                    }
                  ]
                }
              })
            );
          if (first) release();
          else globalThis.late = release;
        });
      };
    });
    await p.click('.device-switch [data-device=android]');
    await p.waitForSelector('main[data-device=android][data-batches="1"][aria-busy=true]');
    assert.deepEqual(await titles(), ['phone']);
    await worker.evaluate(async () => {
      for (let i = 0; i < 50 && !globalThis.late; i++) await new Promise((r) => setTimeout(r, 20));
    });
    await p.click('.device-switch [data-device=web]');
    await ready();
    await worker.evaluate(() => globalThis.late());
    await p.waitForTimeout(150);
    assert.deepEqual(await titles(), ['partial', 'third', 'retry']);
    console.log('Cursor feed first paint and stale-response cancellation passed');
    // Returning while other requests are in flight must win even if their
    // responses arrive after the cached list has already been painted.
    await refreshAll();
    await release(2, api('oneMore'));
    await p.waitForSelector('main[data-batches="1"][aria-busy=true]');
    await p.click('.feed-back');
    await ready();
    await release(1, { contentType: 'text/html', body: html('discarded') });
    await release(3, api('lateAgain'));
    await p.waitForTimeout(100);
    assert.deepEqual(await titles(), ['partial', 'third', 'retry']);
    await p.click('.feed-back');
    assert.deepEqual(await titles(), ['oneMore']);
    assert.equal(pending.size, 0);
    console.log('Undo during partial refresh aborted the outstanding requests and restored both snapshots');
  } finally {
    await ctx.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
