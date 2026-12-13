const start = require('./start.cjs');
const fs = require('node:fs');
const pages = {
  home: 'https://www.bilibili.com/',
  search: 'https://search.bilibili.com/all?keyword=%E6%90%9C%E7%B4%A2',
  history: 'https://www.bilibili.com/history',
  video: 'https://www.bilibili.com/video/BV1gA1LzxENZ/',
  space: 'https://space.bilibili.com/946974/upload/video',
  feed: 'https://t.bilibili.com/'
};
async function inspect(ctx, name) {
  const p = await ctx.newPage();
  const c = await ctx.newCDPSession(p);
  const issues = new Map(),
    media = {};
  const add = (source, text) => {
    const label =
      source +
      ' ' +
      text
        .replace(/\?[^ '"\n]+/g, '?…')
        .replace(/(\/bfs\/(?!seed\/)[^/]+\/)[^ '"\n]+/g, '$1…')
        .slice(0, 180);
    issues.set(label, (issues.get(label) || 0) + 1);
  };
  c.on('Log.entryAdded', ({ entry: e }) => {
    if (['warning', 'error'].includes(e.level)) add(e.source + '/' + e.level, e.text + ' ' + (e.url || ''));
  });
  c.on('Runtime.exceptionThrown', ({ exceptionDetails: e }) =>
    add('throw', e.exception?.description || e.text)
  );
  c.on('Runtime.consoleAPICalled', (e) => {
    if (['warning', 'error'].includes(e.type))
      add('console/' + e.type, e.args.map((a) => a.value || a.description).join(' '));
  });
  c.on('Media.playerPropertiesChanged', (e) => {
    for (const prop of e.properties) {
      if (/decoder|resolution|frameRate/i.test(prop.name)) media[prop.name] = prop.value;
      if (prop.name === 'kVideoTracks') media.track = JSON.parse(prop.value)[0]?.codec;
    }
  });
  for (const domain of ['Log', 'Runtime', 'Media', 'Performance']) await c.send(domain + '.enable');
  const response = await p.goto(pages[name], { waitUntil: 'commit', timeout: 30000 });
  await p.waitForLoadState('domcontentloaded', { timeout: 16000 }).catch(() => {});
  await p.waitForTimeout(name === 'video' ? 6500 : 3000);
  const data = await p.evaluate(() => {
    const v = document.querySelector('video'),
      q = v?.getVideoPlaybackQuality();
    return {
      shell: !!document.querySelector('#bl-home'),
      cards: document.querySelectorAll('#bl-home article').length,
      nodes: document.getElementsByTagName('*').length,
      resources: performance.getEntriesByType('resource').length,
      fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime) || null,
      video: v && {
        ready: v.readyState,
        width: v.videoWidth,
        height: v.videoHeight,
        played: v.currentTime,
        frames: q.totalVideoFrames,
        dropped: q.droppedVideoFrames,
        error: v.error?.code
      }
    };
  });
  const perf = Object.fromEntries(
    (await c.send('Performance.getMetrics')).metrics
      .filter((m) =>
        ['ScriptDuration', 'TaskDuration', 'LayoutDuration', 'RecalcStyleDuration'].includes(m.name)
      )
      .map((m) => [m.name, Math.round(m.value * 1000)])
  );
  const result = {
    name,
    status: response?.status(),
    ...data,
    perf,
    media,
    count: [...issues.values()].reduce((a, b) => a + b, 0),
    issues: Object.fromEntries(issues)
  };
  console.log(JSON.stringify(result));
  await p.close();
  return result;
}
(async () => {
  const ctx = await start(process.env.NATIVE !== '1');
  try {
    const results = [];
    for (const name of process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(pages)) {
      results.push(await inspect(ctx, name));
      fs.writeFileSync(process.env.REPORT || '.work/diagnostics.json', JSON.stringify(results, null, 2));
    }
    const assert = require('node:assert/strict');
    if (process.env.NATIVE !== '1' && process.env.BASELINE !== '1') {
      for (const r of results) {
        assert.equal(r.status, 200, r.name);
        if (['home', 'search', 'history'].includes(r.name)) assert.ok(r.shell, r.name);
        if (['home', 'search'].includes(r.name)) assert.ok(r.cards > 0, r.name);
        if (r.name === 'video') assert.ok(r.video?.played > 0 && !r.video.error, r.name);
        for (const label of Object.keys(r.issues)) {
          assert.doesNotMatch(
            label,
            /chrome-extension:|轻映|ERR_BLOCKED_BY_CLIENT|Content Security Policy|Extension context invalidated|beforeSearch|unload is not allowed|commentpc\/bili-comments\.js was preloaded/i
          );
        }
      }
    }
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
