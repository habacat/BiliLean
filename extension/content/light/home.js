(() => {
  'use strict';
  const { layout, mount, icon } = blNavigation;
  const { node, link, card, videos, archives, clock, safeURL } = blCards;
  const devices = new Map([
    ['web', '电脑端'],
    ['android', '安卓手机'],
    ['iphone', 'iPhone'],
    ['android_hd', '安卓平板'],
    ['ipad', 'iPad']
  ]);
  function mobileCards(rows) {
    const batch = new Map();
    for (const row of rows) {
      if (!row || !/^[1-9]\d{0,17}$/.test(row.aid) || typeof row.title !== 'string' || !row.title.trim())
        continue;
      const path = '/video/av' + row.aid;
      const cover = safeURL(
        String(row.pic || '').replace(/^http:/, 'https:'),
        /^i\d+\.hdslb\.com$/,
        /^\/bfs\//
      );
      batch.set(path, {
        path,
        title: row.title.trim(),
        duration: row.duration > 0 ? clock(row.duration) : '',
        author: row.author,
        space: /^[1-9]\d*$/.test(row.mid) ? 'https://space.bilibili.com/' + row.mid : '',
        views: row.views,
        reason: row.reason,
        cover: cover && !/[@?]/.test(cover) ? cover + '@672w_378h_1c.webp' : cover
      });
    }
    return batch;
  }
  async function extraDesktopCards(index, signal) {
    const data = await blApi.get(
      'web-interface/wbi/index/top/feed/rcmd',
      { fresh_type: 3, ps: 20, fresh_idx: index, fresh_idx_1h: index },
      signal
    );
    if (!Array.isArray(data.item)) throw new Error();
    return archives(data.item.filter((v) => v?.goto === 'av'));
  }

  async function desktopBatch(index, refresh, signal, fixed) {
    if (index === 1 && refresh && !fixed) {
      const res = await fetch('/', { cache: 'no-store', signal });
      if (!res.ok) throw new Error();
      const source = node('template');
      source.innerHTML = await res.text();
      const rows = videos(source.content);
      if (rows.size) return rows;
    }
    return extraDesktopCards(index, signal);
  }

  const homeLayouts = new Map([
    ['standard', '标准网格'],
    ['compact', '紧凑网格'],
    ['large', '大图网格'],
    ['focus', '焦点精选'],
    ['wall', '封面墙'],
    ['double', '双栏列表'],
    ['single', '单栏列表'],
    ['text', '纯文字']
  ]);
  function renderHome(initial, prefs) {
    let { feedDevice: preferred, feedBatches: batches, feedLayout: mode } = prefs;
    if (!homeLayouts.has(mode)) mode = 'standard';
    if (!devices.has(preferred)) preferred = 'web';
    if (![1, 2, 3].includes(batches)) batches = 1;
    const { shell, head, status } = layout('/?bl_original=1', '原版首页');
    const bar = node('div', 'bar recommend-bar');
    const controls = node('div', 'device-switch');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '推荐来源');
    const next = node('button', 'refresh', '换一批');
    next.prepend(icon('refresh'));
    const previousPage = node('button', 'feed-back');
    const previousLabel = node('span', '', '上一批');
    previousPage.append(icon('back'), previousLabel);
    previousPage.hidden = true;
    const settings = node('button', 'feed-settings', '筛选');
    settings.prepend(icon('filter'));
    settings.title = '设置推荐筛选';
    const summary = node('div', 'feed-summary');
    const reveal = node('button', 'feed-reveal');
    const details = node('span');
    summary.hidden = true;
    summary.append(details, reveal);
    const notice = node('div', 'feed-notice');
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    const tools = node('div', 'feed-tools');
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', '推荐设置和换批');
    const layoutLabel = node('label', 'feed-layout');
    layoutLabel.title = '推荐版式';
    const view = node('select');
    view.id = 'bl-layout';
    view.setAttribute('aria-label', '推荐版式');
    for (const [key, label] of homeLayouts) view.add(new Option(label, key));
    view.value = mode;
    layoutLabel.append(icon('layout'), view);
    const count = node('label', 'feed-count');
    count.title = '推荐批数';
    const input = node('select');
    input.id = 'bl-batches';
    input.setAttribute('aria-label', '推荐批数');
    for (const n of [1, 2, 3]) input.add(new Option(n + ' 批', String(n)));
    input.value = String(batches);
    count.append(icon('batches'), input);
    const grid = node('main');
    grid.dataset.layout = mode;
    view.onchange = () => {
      mode = view.value;
      grid.dataset.layout = mode;
      if (mode !== 'text') {
        for (const img of grid.querySelectorAll('img[data-cover]')) {
          img.src = img.dataset.cover;
          delete img.dataset.cover;
        }
      }
      blStore({ feedLayout: mode }).catch(blReport);
    };
    // Keep arrival order for display and the request index for retries.
    // A duplicate-only response still counts as one batch.
    const cache = new Map([['web', { parts: new Map(initial.size ? [[1, initial]] : []), cursor: 0 }]]);
    // Keep a single reversible refresh per source. Only normalized metadata
    // survives a switch, never detached card trees, raw HTML or image data.
    const history = new Map();
    let active = 'web',
      pending,
      webIndex = 0,
      seq = 0;
    let visibleCards = new Map();
    let match,
      showAll = false,
      noticeTimer;
    const creators = new WeakMap();
    function inform(text, action) {
      clearTimeout(noticeTimer);
      notice.replaceChildren(node('span', '', text));
      if (action) notice.append(action);
      notice.hidden = false;
      noticeTimer = setTimeout(() => {
        notice.hidden = true;
        notice.replaceChildren();
      }, 8000);
    }
    settings.onclick = async (e) => {
      if (!e.isTrusted) return;
      if (!(await blMessage({ type: 'feedSettings' }).catch(() => false))) inform('请刷新页面后重试');
    };
    function makeCard(row) {
      const el = card(row, mode !== 'text');
      const uid = blRecommendations.uid(row.space);
      if (uid && row.author) {
        const mute = node('button', 'mute-creator');
        mute.title = '隐藏此 UP 主的推荐';
        mute.setAttribute('aria-label', '隐藏 ' + row.author + ' 的推荐');
        creators.set(mute, { uid, name: row.author });
        el.append(mute);
      }
      return el;
    }
    grid.addEventListener('click', async (e) => {
      const creator = creators.get(e.target);
      if (!creator || !e.isTrusted || !document.documentElement.dataset.blTheme) return;
      const edit = (mute) => blMessage({ type: 'editCreator', ...creator, mute }).catch(() => null);
      const result = await edit(true);
      if (result === 'full') return inform('已隐藏 500 位 UP 主，请先在筛选设置中移出部分名单');
      if (result === 'unchanged') return inform('该 UP 主已在隐藏名单中');
      if (result !== 'saved') return inform('未能隐藏，请刷新后重试');
      const undo = node('button', '', '撤销');
      undo.onclick = async (event) => {
        if (!event.isTrusted) return;
        undo.disabled = true;
        const result = await edit(false);
        if (!undo.isConnected) return;
        if (result === 'saved' || result === 'unchanged') notice.hidden = true;
        else inform('撤销失败，可在推荐筛选中移出');
      };
      inform('已隐藏 ' + creator.name + ' 的推荐', undo);
      if (document.activeElement === document.body && e.detail === 0) undo.focus();
    });
    for (const [key, label] of devices) {
      const button = node('button', '', label);
      button.dataset.device = key;
      button.onclick = () => select(key);
      controls.append(button);
    }
    function indicate(key) {
      for (const button of controls.children) {
        button.setAttribute('aria-pressed', String(button.dataset.device === key));
      }
    }
    function merged(batch) {
      const rows = new Map();
      for (const part of [...batch.parts.values()].slice(0, batches)) {
        for (const [id, v] of part) if (!rows.has(id)) rows.set(id, v);
      }
      return rows;
    }
    function paint(batch) {
      const rows = merged(batch);
      grid.dataset.batches = String(Math.min(batches, batch.parts.size));
      const nextCards = new Map();
      const excluded = new Map();
      for (const row of rows.values()) {
        const reason = match?.(row);
        if (reason) {
          excluded.set(reason, (excluded.get(reason) || 0) + 1);
          if (!showAll) continue;
        }
        const el = visibleCards.get(row) || makeCard(row);
        const mute = el.querySelector('.mute-creator');
        if (mute) mute.hidden = reason === 'UP 主';
        nextCards.set(row, el);
      }
      // Remove only obsolete nodes first. Moving a retained node to close a
      // gap would drop keyboard focus and restart content-visibility work.
      for (const [row, el] of visibleCards) if (!nextCards.has(row)) el.remove();
      let last = null;
      for (const el of nextCards.values()) {
        const at = last ? last.nextElementSibling : grid.firstElementChild;
        if (el !== at) grid.insertBefore(el, at);
        last = el;
      }
      while (grid.lastElementChild && grid.lastElementChild !== last) grid.lastElementChild.remove();
      visibleCards = nextCards;
      summary.hidden = !excluded.size;
      if (excluded.size) {
        const total = [...excluded.values()].reduce((sum, n) => sum + n, 0);
        details.textContent =
          (showAll ? '已显示全部，' : total === rows.size ? '本批全部已隐藏，' : '') +
          [...excluded].map(([label, n]) => label + ' ' + n).join('，');
        reveal.textContent = showAll ? '恢复筛选' : '显示这 ' + total + ' 条';
        reveal.setAttribute('aria-pressed', String(showAll));
      }
      if (!rows.size) grid.append(link('/?bl_original=1', '打开原版首页继续'));
    }
    function display(key, batch) {
      if (key !== active) showAll = false;
      active = key;
      indicate(key);
      grid.dataset.device = key;
      previousPage.hidden = !history.has(key);
      previousLabel.textContent = history.get(key)?.older ? '上一批' : '回到新一批';
      previousPage.title = previousLabel.textContent;
      previousPage.toggleAttribute('data-forward', history.get(key)?.older === false);
      paint(batch);
    }
    async function select(key, refresh = false) {
      const run = ++seq;
      pending?.abort();
      const ctrl = (pending = new AbortController());
      const previous = cache.get(key);
      const batch =
        refresh || !previous
          ? { parts: new Map(), cursor: 0 }
          : { parts: new Map(previous.parts), cursor: previous.cursor };
      indicate(key);
      next.disabled = true;
      grid.setAttribute('aria-busy', 'true');
      status.textContent = '正在加载' + devices.get(key) + '推荐…';
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]);
      let firstPaint = true;
      function show() {
        if (firstPaint && refresh) {
          if (previous?.parts.size) history.set(key, { batch: previous, older: true });
          showAll = false;
        }
        firstPaint = false;
        cache.set(key, batch);
        display(key, batch);
        next.disabled = false;
        status.textContent = '';
      }
      if (batch.parts.size) show();
      if (key === 'web') {
        // Desktop pages are independent. Paint each successful result immediately;
        // only the final status waits for the slowest request.
        const requests = [];
        for (let index = 1; batch.parts.size + requests.length < batches; index++) {
          if (batch.parts.has(index)) continue;
          requests.push(
            desktopBatch(prefs.fixed ? ++webIndex : index, refresh, signal, prefs.fixed).then((rows) => {
              if (run !== seq || signal.aborted || !rows.size) return;
              batch.parts.set(index, rows);
              show();
            })
          );
        }
        await Promise.allSettled(requests);
      } else {
        // App feeds require the cursor from the preceding response.
        while (batch.parts.size < batches && !signal.aborted) {
          if (batch.parts.size && !batch.cursor) break;
          const result = await blMessage({
            type: 'deviceFeed',
            device: key,
            refresh,
            cursor: batch.cursor
          }).catch(() => null);
          if (run !== seq) return;
          if (signal.aborted || !Array.isArray(result?.rows)) break;
          const rows = mobileCards(result.rows);
          if (!rows.size) break;
          batch.parts.set(batch.parts.size + 1, rows);
          batch.cursor = result.cursor;
          show();
        }
      }
      if (run !== seq) return;
      pending = null;
      next.disabled = false;
      grid.setAttribute('aria-busy', 'false');
      if (!batch.parts.size) {
        display(active, cache.get(active));
        status.textContent = blConnected()
          ? devices.get(key) +
            '推荐暂不可用，' +
            (cache.get(active).parts.size ? '保留' + devices.get(active) + '列表。' : '请重试。')
          : '扩展已更新，请刷新页面。';
        return;
      }
      const old = refresh && previous ? merged(previous) : null;
      const repeated = old?.size && [...merged(batch).keys()].every((id) => old.has(id));
      status.textContent =
        batch.parts.size < batches
          ? '本次仅加载 ' + batch.parts.size + ' 批'
          : repeated
            ? '暂时没有新推荐，稍后再试。'
            : '';
      if (preferred !== key) {
        preferred = key;
        const saved = await blStore({ feedDevice: key }).catch(() => false);
        if (!saved && run === seq) status.textContent = '本次已切换，刷新页面后可保存偏好。';
      }
    }
    input.onchange = () => {
      batches = Number(input.value);
      blStore({ feedBatches: batches }).catch(blReport);
      select(controls.querySelector('[aria-pressed=true]')?.dataset.device || active);
    };
    previousPage.onclick = () => {
      const saved = history.get(active);
      if (!saved) return;
      ++seq;
      pending?.abort();
      pending = null;
      history.set(active, { batch: cache.get(active), older: !saved.older });
      cache.set(active, saved.batch);
      showAll = false;
      display(active, saved.batch);
      grid.setAttribute('aria-busy', 'false');
      next.disabled = false;
      status.textContent = saved.batch.parts.size < batches ? '已恢复 ' + saved.batch.parts.size + ' 批' : '';
    };
    reveal.onclick = () => {
      showAll = !showAll;
      paint(cache.get(active));
    };
    next.onclick = () => select(active, true);
    tools.append(layoutLabel, count, settings, previousPage, next);
    bar.append(node('h1', '', '推荐视频'), controls, tools, status);
    shell.append(head, bar, summary, grid, notice);
    blRecommendations.watch(prefs, false, (matcher) => {
      match = matcher;
      showAll = false;
      settings.setAttribute('aria-pressed', String(!!match));
      if (grid.dataset.device) paint(cache.get(active));
    });
    mount(shell);
    if (preferred === 'web' && initial.size) display('web', cache.get('web'));
    if (preferred !== 'web' || !initial.size || batches > 1) select(preferred);
  }

  blStatic('home', (source, prefs) => renderHome(prefs.fixed ? new Map() : videos(source), prefs));
})();
