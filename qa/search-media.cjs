// Exercise both the inert bootstrap reader and the fixed interface's JSON route.
const assert = require('node:assert/strict');
const start = require('./start.cjs');
const search = 'https://search.bilibili.com/all?keyword=守护解放西';
const watch = 'https://www.bilibili.com/bangumi/play/';
const video = { type: 'video', bvid: 'BV1mguiz9EzU', title: '普通投稿' };
const season = {
  type: 'media_ft',
  title: '<em class="keyword">守护</em>解放西',
  url: watch + 'ss52',
  cover: 'https://unrelated.example/poster',
  desc: '&lt;img src=x&gt;',
  eps: [
    { id: 7, index_title: '5', url: watch + 'ep7?spm_id_from=111', badges: [{ text: '会员' }] },
    { id: 7, index_title: '5', url: watch + 'ep7' },
    { id: 8, title: '6', url: watch + 'ep8', badges: [{ text: '预告' }] },
    { id: 9, title: '9', url: watch + 'ep8' },
    { id: 10, title: '广告', url: watch + 'ep10', is_ad: 1 },
    { title: '推广', url: 'https://unrelated.example/bangumi/play/ep11' }
  ]
};
const anime = {
  type: 'media_bangumi',
  title: '长篇番剧',
  url: watch + 'ss53',
  eps: Array.from({ length: 111 }, (_, i) => ({
    id: 100 + i,
    title: String(i + 1),
    url: watch + 'ep' + (100 + i)
  }))
};
const data = {
  page: 1,
  numPages: 5,
  top_tlist: { media_ft: 9, media_bangumi: 14 },
  result: [
    {
      result_type: 'media_ft',
      data: [
        null,
        { ...season, is_ad: 1 },
        { ...season, url: 'javascript:void(0)' },
        { ...season, url: 'https://other.example/bangumi/play/ss52' },
        season
      ]
    },
    { result_type: 'media_bangumi', data: [anime] },
    { result_type: 'video', data: [video, { ...video, bvid: 'BV0000000000', is_ad: true }] }
  ]
};
(async () => {
  const ctx = await start();
  try {
    const w = ctx.serviceWorkers()[0],
      p = ctx.pages()[0],
      requests = [],
      errors = [];
    p.setDefaultTimeout(5500);
    ctx.on('weberror', (e) => errors.push(e.error().message));
    await ctx.setOffline(true);
    let mode = '';
    await p.route('**/*', (r) => {
      const req = r.request(),
        u = new URL(req.url());
      if (req.resourceType() === 'document') {
        const all = { ...data, page: Number(u.searchParams.get('page') || 1) };
        if (mode === 'only') all.result = data.result.slice(0, 1);
        const state = JSON.stringify({ searchResponse: { searchAllResponse: all } });
        const body = `<html><script>window.__pinia=(function(a){return ${state}}(0))</script><script>window.unexpected=true</script></html>`;
        return r.fulfill({ body, contentType: 'text/plain; charset=utf-8' });
      }
      if (u.hostname === 'unrelated.example') errors.push(u.hostname);
      if (!u.pathname.includes('/web-interface/search/')) return r.abort();
      const headers = {
        'access-control-allow-origin': new URL(search).origin,
        'access-control-allow-credentials': 'true'
      };
      const type = u.pathname.endsWith('/type');
      requests.push([req.method(), type ? 'video' : 'all']);
      if (mode === 'fail' && !type) return r.fulfill({ headers, status: 503 });
      return r.fulfill({ headers, json: { code: 0, data: type ? { page: 1, result: [video] } : data } });
    });
    const go = async (url = search) => {
      await p.goto(url);
      await p.waitForSelector(mode === 'only' ? '.show-item' : 'main article');
    };
    await go();
    assert.equal(await p.locator('.show-results').count(), 2);
    assert.equal(await p.locator('.show-item').count(), 2);
    assert.equal(await p.locator('.show-item :is(img,script)').count(), 0);
    assert.equal(await p.evaluate(() => window.unexpected), undefined);
    assert.equal(await p.locator('.show-item h2 a').first().innerText(), '守护解放西');
    assert.equal(await p.locator('.show-choices').first().locator('a').count(), 2);
    assert.equal(await p.locator('.show-episode').first().getAttribute('href'), watch + 'ep7');
    assert.equal(await p.locator('.show-episode .show-vip').innerText(), '会员');
    assert.deepEqual(
      await p.locator('.show-all').evaluateAll((els) => els.map((e) => new URL(e.href).pathname)),
      ['/pgc', '/bangumi']
    );
    assert.equal(await p.locator('main article').count(), 1);
    assert.equal(await p.locator('.show-grid a').count(), 0);
    await p.locator('.show-more').click();
    assert.equal(await p.locator('.show-grid a').count(), 50);
    await p.locator('.show-picker select').selectOption('100');
    assert.equal(await p.locator('.show-grid a').count(), 11);
    assert.equal(await p.locator('.show-grid a').last().getAttribute('href'), watch + 'ep210');
    await p.setViewportSize({ width: 390, height: 844 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.locator('.show-more').click();
    assert.equal(await p.locator('.show-picker').isVisible(), false);
    for (const url of [
      search + '&page=2',
      search + '&duration=4',
      search.replace('/all', '/video'),
      search + '&order=click'
    ]) {
      await go(url);
      assert.equal(await p.locator('.show-results').count(), 0);
    }
    mode = 'only';
    await go();
    assert.equal(await p.locator('main article').count(), 0);
    assert.doesNotMatch(await p.locator('body').innerText(), /当前页没有视频/);
    assert.deepEqual(requests, []);
    await w.evaluate(() => chrome.storage.local.set({ fixed: true }));
    mode = 'fixed';
    await go();
    assert.equal(await p.locator('.show-results').count(), 2);
    mode = 'fail';
    await go();
    assert.equal(await p.locator('.show-results').count(), 0);
    assert.deepEqual(requests, [
      ['GET', 'all'],
      ['GET', 'all'],
      ['GET', 'video']
    ]);
    assert.deepEqual(errors, []);
    console.log(
      'Catalog and video groups, filtering, episode paging, display-only and fallback cases passed'
    );
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
