const start = require('./start.cjs');
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
(async () => {
  const dir = fs.mkdtempSync(path.resolve('.work/restart-'));
  try {
    for (const stage of [0, 1, 2]) {
      const ctx = await start(true, dir);
      try {
        const p = ctx.pages()[0];
        await p.route('https://www.bilibili.com/video/**', (r) =>
          r.fulfill({
            status: 200,
            contentType: 'text/html',
            body: '<!doctype html><div id="bilibili-player"><video></video></div><div contenteditable="true" id="edit"></div>'
          })
        );
        await p.goto('https://www.bilibili.com/video/BV0000000000/');
        await p.waitForTimeout(450);
        const speed = () => p.locator('video').evaluate((v) => v.playbackRate);
        console.log('restart', stage, await speed());
        assert.equal(await speed(), stage === 1 ? 1.3 : 1);
        if (stage === 0) for (const key of ['v', 'v', 'v']) await p.keyboard.press(key);
        else await p.keyboard.press('z');
        await p.waitForTimeout(350);
        assert.equal(await speed(), stage === 1 ? 1 : 1.3);
        await p.locator('#edit').focus();
        await p.keyboard.type('vxzf');
        assert.equal(await p.locator('#edit').innerText(), 'vxzf');
      } finally {
        await ctx.close();
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
})();
