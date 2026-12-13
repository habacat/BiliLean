const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const ext = path.resolve(process.env.EXT_DIR || 'extension');
const channel = process.argv[2] || 'chrome';
async function start(enabled = true, profile = '') {
  const args = enabled
    ? channel === 'chrome'
      ? ['--enable-unsafe-extension-debugging']
      : ['--disable-extensions-except=' + ext, '--load-extension=' + ext]
    : [];
  const ctx = await chromium.launchPersistentContext(profile, {
    channel,
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN'
  });
  try {
    const c = await ctx.browser().newBrowserCDPSession();
    console.log((await c.send('Browser.getVersion')).product);
    if (enabled && channel === 'chrome') {
      const { id } = await c.send('Extensions.loadUnpacked', { path: ext });
      const list = (await c.send('Extensions.getExtensions')).extensions.filter((x) => x.enabled);
      assert.deepEqual(
        list.map((x) => x.id),
        [id]
      );
    }
    if (enabled) {
      const w = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 6000 }));
      const info = await w.evaluate(() => ({
        root: chrome.runtime.getURL(''),
        popup: chrome.runtime.getURL(chrome.runtime.getManifest().action.default_popup),
        worker: chrome.runtime.getURL(chrome.runtime.getManifest().background.service_worker)
      }));
      assert.equal(w.url(), info.worker);
      ctx.extensionURL = info.root;
      ctx.popupURL = info.popup;
      ctx.waitURL = new URL('ui/wait/wait.html', info.root).href;
      ctx.placeholderURL = new URL('assets/placeholders/blank.png', info.root).href;
      console.log(await w.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets()));
    }
    return ctx;
  } catch (e) {
    await ctx.close();
    throw e;
  }
}
module.exports = start;
