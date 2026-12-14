// Exercise the packaged resources through extension URLs with the network offline.
const assert = require('node:assert/strict');
const start = require('./start.cjs');

(async () => {
  const ctx = await start();
  try {
    const panel = ctx.pages()[0];
    const failures = [];
    ctx.on('requestfailed', (request) => {
      if (request.url().startsWith(ctx.extensionURL)) failures.push(request.url());
    });
    ctx.on('weberror', (error) => failures.push(error.error().message));
    await ctx.setOffline(true);
    await panel.goto(ctx.popupURL);
    await panel.waitForSelector('#enabled:enabled', { timeout: 5000 });
    const resources = await panel.evaluate(async () => {
      const manifest = chrome.runtime.getManifest();
      const files = new Set([
        manifest.options_page,
        ...Object.values(manifest.icons),
        manifest.background.service_worker,
        ...manifest.content_scripts.flatMap((entry) => [...(entry.js || []), ...(entry.css || [])]),
        ...manifest.web_accessible_resources.flatMap((entry) => entry.resources),
        ...manifest.declarative_net_request.rule_resources.map((group) => group.path)
      ]);
      const missing = [];
      for (const file of files) {
        const response = await fetch(chrome.runtime.getURL(file));
        if (!response.ok || !(await response.arrayBuffer()).byteLength) missing.push(file);
      }
      const image = document.querySelector('header img');
      await image.decode();
      return { checked: files.size, missing, icon: image.naturalWidth, width: document.body.offsetWidth };
    });
    assert.deepEqual(resources.missing, []);
    assert.equal(resources.icon, 48);
    assert.equal(resources.width, 336);
    console.log('Manifest and popup assets', resources);
    const image = await panel.evaluate(async (src) => {
      const i = new Image();
      i.src = src;
      await i.decode();
      return [i.naturalWidth, i.naturalHeight];
    }, ctx.placeholderURL);
    assert.deepEqual(image, [1, 1]);
    const w = ctx.serviceWorkers()[0];
    assert.deepEqual(
      await w.evaluate(() => [typeof blReadSettings, typeof blCleanVideoURL, typeof blSegments]),
      ['function', 'function', 'function']
    );
    const url = 'https://www.bilibili.com/video/BV1gA1LzxENZ/?p=2&t=81';
    const address =
      ctx.waitURL + '#' + new URLSearchParams({ url: url + '&spm_id_from=test', title: '待播放' });
    const ready = ctx.waitForEvent('page');
    await panel.evaluate((address) => chrome.tabs.create({ url: address, active: false }), address);
    const waiting = await ready;
    await waiting.waitForSelector('#go[href]', { timeout: 5000 });
    assert.equal(await waiting.title(), '待播放');
    assert.equal(await waiting.locator('#go').getAttribute('href'), url);
    await waiting.close();
    assert.deepEqual(failures, []);
    console.log('Worker imports, transparent placeholder, inactive wait page and URL cleanup passed');
  } finally {
    await ctx.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
