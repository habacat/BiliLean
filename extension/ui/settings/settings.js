(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const names = {
    anime: '番剧',
    live: '直播',
    game: '游戏中心',
    shop: '会员购',
    manga: '漫画',
    match: '赛事',
    app: '下载客户端',
    vip: '大会员',
    message: '消息',
    dynamic: '动态',
    fav: '收藏',
    history: '历史',
    creation: '创作中心',
    upload: '投稿'
  };
  const flags = [
    'searchSuggestions',
    'blockGoodsFeed',
    'blockGoodsComments',
    'holdSpace',
    'equalizer',
    'downloadTools',
    'episodeLayout',
    'episodeRecommendations',
    'episodeShare',
    'episodeChannel',
    'previewRange',
    'skipSponsors',
    'episodeCommunity',
    'segmentMarkers',
    'segmentEditor'
  ];
  const presets = [
    blDefaults.eqBands,
    [-4, -3, -2, -1, 1, 3, 4, 2, 0, -1],
    [5, 5, 4, 2, 0, 0, 0, 0, 0, 0],
    [-1, -1, 0, 0, 0, 1, 2, 3, 4, 3],
    [-6, -5, -3, 0, 2, 3, 2, 0, -2, -3]
  ];
  const frequencies = blFrequencies.map((hz) => (hz >= 1000 ? hz / 1000 + 'k' : String(hz)));
  const entries = new Map(),
    lines = new Map();
  let prefs, port, notice, writeTimer;
  function notify(text) {
    $('notice').textContent = text;
    clearTimeout(notice);
    notice = setTimeout(() => ($('notice').textContent = ''), 2600);
  }
  async function save(patch) {
    try {
      Object.assign(prefs, patch);
      await chrome.storage.local.set(patch);
      notify(prefs.enabled ? '已保存' : '轻映已暂停，设置已保存');
    } catch {
      notify('保存失败，请重新打开设置');
    }
  }
  function nav() {
    const headerItems = Object.fromEntries([...entries].map(([key, input]) => [key, input.checked]));
    save({ headerItems });
  }
  function header() {
    for (const [id, input] of entries) input.checked = prefs.headerItems[id];
  }
  function segmentOptions() {
    const { rules, types, modes, supports } = blSegmentConfig;
    const fields = new Map();
    const paint = () => {
      const values = rules(prefs.segmentRules);
      for (const [key, { color, select }] of fields) {
        color.value = values[key].color;
        select.value = values[key].mode;
      }
    };
    for (const [key, [name, , description]] of Object.entries(types)) {
      const row = document.createElement('div');
      const color = document.createElement('input');
      color.type = 'color';
      color.setAttribute('aria-label', name + '标记颜色');
      const label = document.createElement('label');
      const help = document.createElement('small');
      help.textContent = description;
      label.append(name, help);
      const select = document.createElement('select');
      label.htmlFor = select.id = 'segment-' + key;
      select.setAttribute('aria-label', name + '处理方式');
      for (const [mode, title] of Object.entries(modes))
        if (supports(key, 'skip') || mode === 'mark' || mode === 'off') select.add(new Option(title, mode));
      color.onchange = select.onchange = () => {
        const segmentRules = rules(prefs.segmentRules);
        segmentRules[key] = { color: color.value, mode: select.value };
        save({ segmentRules });
      };
      fields.set(key, { select, color });
      row.append(color, label, select);
      $('segment-rules').append(row);
    }
    $('segment-reset').onclick = () => {
      save({ segmentRules: {} });
      paint();
    };
    paint();
    return paint;
  }
  function loadRules(rules) {
    for (const [key, value] of Object.entries(rules)) {
      const el = $('feed-form').elements.namedItem(key);
      if (el.type === 'checkbox') el.checked = value;
      else el.value = value || '';
    }
    $('feed-validation').textContent = '';
  }
  function creators() {
    const group = $('muted-group');
    group.hidden = !prefs.mutedCreators.length;
    $('muted-count').textContent = prefs.mutedCreators.length;
    $('muted-list').replaceChildren(
      ...prefs.mutedCreators.map(({ uid, name }) => {
        const row = document.createElement('div');
        const label = document.createElement('span');
        const code = document.createElement('small');
        code.textContent = 'UID ' + uid;
        label.append(name, code);
        const remove = document.createElement('button');
        remove.textContent = '移出';
        remove.setAttribute('aria-label', '移出 ' + (name || uid));
        remove.onclick = async () => {
          remove.disabled = true;
          const result = await blMessage({ type: 'editCreator', uid, mute: false }).catch(() => null);
          if (result !== 'saved' && result !== 'unchanged') {
            remove.disabled = false;
            notify('移出失败，请重新打开设置');
          }
        };
        row.append(label, remove);
        return row;
      })
    );
  }
  function recommendations() {
    loadRules(prefs.feedRules);
    creators();
    $('clear-feed').onclick = () => {
      loadRules(blDefaults.feedRules);
      $('feed-validation').textContent = '保存后清空条件';
    };
    $('feed-form').oninput = () => ($('feed-validation').textContent = '');
    $('feed-form').onsubmit = (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const feedRules = {
        minSeconds: Number(form.get('minSeconds')),
        minViews: Number(form.get('minViews')),
        keepFollowed: form.has('keepFollowed'),
        related: form.has('related'),
        titles: form.get('titles').trim(),
        authors: form.get('authors').trim()
      };
      try {
        blRecommendations.compile(feedRules, []);
      } catch (e) {
        $('feed-validation').textContent = e.message;
        return;
      }
      $('feed-validation').textContent = '';
      save({ feedRules });
    };
  }
  function eq() {
    const values = prefs.eqBands;
    $('preset').selectedIndex = presets.findIndex((row) => row.every((n, i) => values[i] === n));
    if ($('preset').selectedIndex < 0) $('preset').selectedIndex = 5;
    [...$('bands').children].forEach((label, i) => {
      label.querySelector('input').value = values[i];
      label.firstChild.value = (values[i] > 0 ? '+' : '') + values[i];
    });
    $('eqPreamp').value = prefs.eqPreamp;
    $('gain').value = prefs.eqPreamp + ' dB';
  }
  function adjust() {
    eq();
    clearTimeout(writeTimer);
    writeTimer = setTimeout(() => save({ eqBands: prefs.eqBands, eqPreamp: prefs.eqPreamp }), 60);
  }
  function sources() {
    for (const [id, name, host] of blSources.rows) {
      const row = document.createElement('label');
      row.className = 'route-grid';
      if (host) row.title = host;
      const label = document.createElement('span');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'cdn';
      radio.value = id;
      radio.checked = prefs.cdn === id;
      radio.onchange = () => save({ cdn: id });
      label.append(radio, name);
      const rate = document.createElement('span'),
        ms = document.createElement('span');
      rate.className = 'rate';
      rate.textContent = id === 'auto' ? '原站调度' : '—';
      ms.textContent = '—';
      row.append(label, rate, ms);
      $('lines').append(row);
      lines.set(id, { rate, ms, radio });
    }
  }
  function finish(text) {
    for (const { rate } of lines.values()) if (rate.textContent === '等待') rate.textContent = '—';
    const old = port;
    port = null;
    old?.disconnect();
    $('test').textContent = '一键测速';
    $('summary').textContent = text;
    $('player').disabled = false;
  }
  function test() {
    if (port) return finish('已停止测速');
    const id = Number($('player').value);
    if (!id) return finish('请先打开视频并开始播放');
    const session = (port = chrome.tabs.connect(id, { name: 'bl-speed', frameId: 0 }));
    let count = 0,
      ok = 0,
      max = 0;
    $('player').disabled = true;
    $('test').textContent = '停止测速';
    $('summary').textContent = '正在读取播放线路…';
    for (const [key, line] of lines)
      if (key !== 'auto') {
        line.rate.classList.remove('best');
        line.rate.textContent = '等待';
        line.ms.textContent = '—';
        line.rate.style.removeProperty('--bar');
        line.speed = 0;
      }
    session.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (port === session) finish('连接已断开，请刷新视频页再试');
    });
    session.onMessage.addListener((msg) => {
      if (port !== session) return;
      if (msg.done) {
        const best = blSources.rows.find(([id]) => max > 0 && lines.get(id).speed === max);
        if (best) lines.get(best[0]).rate.classList.add('best');
        return finish('测速完成，' + ok + ' 条可用' + (best ? '，最快为 ' + best[1] : ''));
      }
      if (!msg.id) {
        if (msg.error) finish(msg.error);
        return;
      }
      const line = lines.get(msg.id);
      if (!line) return;
      count++;
      $('summary').textContent =
        '已测 ' + count + ' / ' + (lines.size - 1) + '，' + (msg.error ? '当前线路不可用' : '下载中');
      if (msg.error) {
        line.rate.textContent = msg.error;
        return;
      }
      ok++;
      line.speed = msg.rate;
      max = Math.max(max, msg.rate);
      line.rate.textContent = msg.rate.toFixed(2) + ' MB/s';
      line.ms.textContent = msg.ms + ' ms';
      for (const item of lines.values())
        if (item.speed) item.rate.style.setProperty('--bar', (item.speed / max) * 100 + '%');
    });
    session.postMessage('start');
  }
  async function players() {
    if (port) return;
    const tabs = await chrome.tabs.query({
      url: [
        'https://www.bilibili.com/video/*',
        'https://www.bilibili.com/list/*',
        'https://www.bilibili.com/bangumi/play/*'
      ]
    });
    if (port) return;
    const selected = $('player').value || location.hash.slice(1);
    $('player').replaceChildren(...tabs.map((tab) => new Option(tab.title || '视频页', tab.id)));
    if (tabs.some((t) => String(t.id) === selected)) $('player').value = selected;
    if (!tabs.length) $('player').add(new Option('请先打开 B 站视频', ''));
  }
  async function init() {
    prefs = await blReadSettings();
    document.documentElement.dataset.theme = prefs.theme;
    for (const btn of document.querySelectorAll('nav button'))
      btn.onclick = () => {
        document.querySelector('nav [aria-current]')?.removeAttribute('aria-current');
        btn.setAttribute('aria-current', 'page');
        for (const section of document.querySelectorAll('section'))
          section.hidden = section.id !== btn.dataset.view;
        if (btn.dataset.view === 'routes') players();
      };
    recommendations();
    const paintSegments = segmentOptions();
    if (location.hash === '#recommend') document.querySelector('[data-view="recommend"]').click();
    if (location.hash === '#segments') document.querySelector('[data-view="segments"]').click();
    Object.keys(blDefaults.headerItems).forEach((key, i) => {
      const label = document.createElement('label'),
        input = document.createElement('input');
      input.type = 'checkbox';
      input.name = key;
      input.onchange = nav;
      label.append(names[key], input);
      entries.set(key, input);
      $(i < 7 ? 'left' : 'right').append(label);
    });
    header();
    $('defaults').onclick = () => {
      save({ headerItems: blDefaults.headerItems });
      header();
    };
    for (const key of flags) {
      $(key).checked = prefs[key];
      $(key).onchange = () => save({ [key]: $(key).checked });
    }
    const themes = document.querySelectorAll('input[name="commentTheme"]');
    for (const radio of themes) {
      radio.checked = radio.value === prefs.commentTheme;
      radio.onchange = () => save({ commentTheme: radio.value });
    }
    $('doubleClickDelay').value = prefs.doubleClickDelay;
    $('doubleClickDelay').onchange = () => save({ doubleClickDelay: Number($('doubleClickDelay').value) });
    $('commentFilters').value = prefs.commentFilters;
    $('save').onclick = () => {
      const commentFilters = $('commentFilters').value.trim();
      try {
        blFilters(commentFilters);
      } catch (e) {
        $('validation').textContent = e.message;
        return;
      }
      $('validation').textContent = '';
      save({ commentFilters });
    };
    for (let n = 1.25; n <= 4; n += 0.25) $('holdRate').add(new Option(n + '×', n));
    $('leveling').value = prefs.leveling;
    $('leveling').onchange = () => save({ leveling: $('leveling').value });
    $('holdRate').value = prefs.holdRate;
    $('holdRate').onchange = () => save({ holdRate: Number($('holdRate').value) });
    frequencies.forEach((freq, index) => {
      const label = document.createElement('label'),
        input = document.createElement('input');
      input.type = 'range';
      input.min = -12;
      input.max = 12;
      input.step = 1;
      input.setAttribute('aria-label', freq + ' Hz');
      input.oninput = () => {
        prefs.eqBands = [...prefs.eqBands];
        prefs.eqBands[index] = Number(input.value);
        adjust();
      };
      label.append(document.createElement('output'), input, freq);
      $('bands').append(label);
    });
    $('eqPreamp').oninput = () => {
      prefs.eqPreamp = Number($('eqPreamp').value);
      adjust();
    };
    $('preset').onchange = () => {
      prefs.eqBands = [...presets[$('preset').selectedIndex]];
      adjust();
    };
    $('flat').onclick = () => {
      prefs.eqBands = [...presets[0]];
      prefs.eqPreamp = 0;
      adjust();
    };
    eq();
    sources();
    await players();
    window.addEventListener('focus', players);
    $('test').onclick = test;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      for (const [k, v] of Object.entries(changes))
        if (Object.hasOwn(blDefaults, k)) prefs[k] = blPreference(k, v.newValue);
      if (changes.theme) document.documentElement.dataset.theme = prefs.theme;
      if (changes.headerItems) header();
      if (changes.segmentRules) paintSegments();
      if (changes.cdn) for (const [key, line] of lines) line.radio.checked = key === prefs.cdn;
      if (changes.eqBands || changes.eqPreamp) eq();
      if (changes.commentFilters) $('commentFilters').value = prefs.commentFilters;
      if (changes.feedRules) loadRules(prefs.feedRules);
      if (changes.mutedCreators) creators();
      if (changes.leveling) $('leveling').value = prefs.leveling;
      if (changes.holdRate) $('holdRate').value = prefs.holdRate;
      if (changes.doubleClickDelay) $('doubleClickDelay').value = prefs.doubleClickDelay;
      if (changes.commentTheme)
        for (const radio of themes) radio.checked = radio.value === prefs.commentTheme;
      for (const key of flags) if (changes[key]) $(key).checked = prefs[key];
    });
  }
  init().catch((e) => {
    notify('请重新打开设置');
    blReport(e);
  });
})();
