// Generate local H.264/AAC tracks and let the real browser save all three outputs.
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { execFileSync } = require('node:child_process');
const start = require('./start.cjs');
const dir = fs.mkdtempSync(path.resolve('.work', 'qa-download-'));
const run = (tool, args) => execFileSync(tool, args, { windowsHide: true, encoding: 'utf8' });
(async () => {
  const ctx = await start();
  try {
    const p = ctx.pages()[0];
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => console.error('Page error', e.message));
    const origin = 'https://www.bilibili.com',
      url = origin + '/video/BV0000000000/';
    const base = 'https://sample.mcdn.bilivideo.cn:8082/upgcxcode/01/02/100/';
    const streams = {};
    for (const key of ['video', 'audio', 'high']) {
      const dest = path.join(dir, key + '.m4s');
      const args =
        key !== 'audio'
          ? [
              'testsrc2=size=' + (key === 'high' ? '1280x720' : '320x180') + ':rate=24:duration=3',
              '-c:v',
              'libx264',
              '-g',
              '24'
            ]
          : ['sine=frequency=440:duration=3', '-c:a', 'aac'];
      run('ffmpeg', [
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        ...args,
        '-movflags',
        '+frag_keyframe+empty_moov+default_base_moof',
        '-frag_duration',
        '1000000',
        '-f',
        'mp4',
        dest
      ]);
      streams[key] = fs.readFileSync(dest);
    }
    await p.route('**/*', (r) => {
      const u = r.request().url();
      if (u === url)
        return r.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><h1 class="video-title">QA Sample</h1><div id="bilibili-player"><div class="bpx-player-video-area" style="position:relative;width:640px;height:360px;background:black"><div class="bpx-player-video-wrap"><video muted></video></div></div></div>'
        });
      if (u.startsWith(base))
        return r.fulfill({
          headers: { 'Access-Control-Allow-Origin': origin },
          contentType: 'application/octet-stream',
          body: streams[u.includes('audio') ? 'audio' : u.includes('high') ? 'high' : 'video']
        });
      return r.abort();
    });
    await p.goto(url);
    await p.waitForSelector('html[data-bl-ready]', { state: 'attached' });
    await p.evaluate(async (base) => {
      window.__playinfo__ = { data: { dash: {} } };
      for (const key of ['video', 'audio'])
        __playinfo__.data.dash[key] = [
          { id: key === 'video' ? 16 : 30216, height: 180, baseUrl: base + key + '.m4s' }
        ];
      __playinfo__.data.dash.video.push({ id: 64, height: 720, baseUrl: base + 'high.m4s' });
      for (const key of ['video', 'audio']) {
        const x = new XMLHttpRequest();
        x.open('GET', base + key + '.m4s');
        x.responseType = 'arraybuffer';
        await new Promise((ok, fail) => {
          x.onload = ok;
          x.onerror = fail;
          x.send();
        });
        if (key === 'video') {
          const v = document.querySelector('video');
          v.src = URL.createObjectURL(new Blob([x.response], { type: 'video/mp4' }));
          await v.play();
        }
      }
    }, base);
    for (const [i, types] of [
      ['0', ['video', 'audio']],
      ['1', ['audio']],
      ['2', ['video']]
    ]) {
      await p.mouse.move(300, 210);
      await p.locator('#bl-download > button').hover();
      const quality = p.locator('#bl-download select');
      assert.equal(await quality.locator('option').count(), 3);
      await quality.selectOption(i === '0' ? '64' : '0');
      const before = Date.now();
      const [item] = await Promise.all([
        p.waitForEvent('download', { timeout: 5000 }),
        p.locator('#bl-download div button').nth(Number(i)).click()
      ]).catch(async (error) => {
        console.error('Download mode', i, 'status', await p.locator('#bl-download').innerText());
        throw error;
      });
      console.log('Download event after', Date.now() - before, 'ms');
      const file = path.join(dir, item.suggestedFilename());
      await item.saveAs(file);
      const info = JSON.parse(
        run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file])
      );
      assert.deepEqual(
        info.streams.map((t) => t.codec_type),
        types
      );
      assert.ok(Math.abs(Number(info.format.duration) - 3) < 0.2);
      if (i !== '1') assert.equal(info.streams[0].height, i === '0' ? 720 : 180);
      assert.equal(await p.locator('video').evaluate((v) => v.videoHeight), 180);
      run('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-f', 'null', '-']);
      console.log(item.suggestedFilename(), types, info.format.duration, 'decoded successfully');
    }
    // A page-supplied track must pass the isolated-world URL check before fetch.
    await p.mouse.move(300, 210);
    await p.locator('#bl-download > button').hover();
    await p.evaluate(() => {
      window.addEventListener(
        'bl-track-request',
        (e) => {
          if (typeof e.detail !== 'number') return;
          e.stopImmediatePropagation();
          const video = [
            'https://media.invalid/upgcxcode/01/02/100/video.m4s',
            'https://upos-sz-mirrorcos.bilivideo.com/other/video.m4s',
            'http://upos-sz-mirrorcos.bilivideo.com/upgcxcode/01/02/100/video.m4s'
          ];
          document.dispatchEvent(new CustomEvent('bl-tracks', { detail: JSON.stringify({ video }) }));
        },
        true
      );
    });
    await p.locator('#bl-download div button').last().click();
    assert.match(await p.locator('#bl-download [role=status]').innerText(), /暂未取得所需轨道/);
    console.log('Rejected invalid host, path and protocol');
  } finally {
    await ctx.close();
    for (const item of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, item));
    fs.rmdirSync(dir);
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
