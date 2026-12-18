(() => {
  'use strict';
  if (blPage.kind !== 'watch') return;
  const { node, link, card, archives, safeURL } = blCards;
  const { params } = blPage;
  const id = location.pathname.split('/')[2];
  const numeric = (value) => /^[1-9]\d{0,18}$/.test(value);
  const original = new URL(location.href);
  original.searchParams.set('bl_original', '1');
  const identity = id.startsWith('av') ? { aid: id.slice(2) } : { bvid: id };
  function partURL(page) {
    const target = new URL(location.pathname, location.origin);
    if (page > 1) target.searchParams.set('p', page);
    return target.href;
  }
  function pageParts(view, section, current) {
    if (view.pages.length < 2) return;
    const label = node('h2', '', '选集');
    const index = node('small', '', current.page + ' / ' + view.pages.length);
    label.append(index);
    const list = node('div', 'fixed-parts');
    let selected;
    for (const part of view.pages) {
      if (!numeric(part?.page)) continue;
      const a = link(partURL(part.page), 'P' + part.page + '　' + (part.part || ''));
      a.title = a.textContent;
      if (part === current) {
        a.setAttribute('aria-current', 'page');
        selected = a;
      }
      list.append(a);
    }
    section.append(label, list);
    if (selected)
      requestAnimationFrame(() => {
        list.scrollTop = selected.offsetTop - list.clientHeight / 3;
      });
  }
  function related(rows, side, prefs) {
    const items = [...archives(rows).values()].filter((row) => row.path !== '/video/' + id);
    if (!items.length) return;
    const heading = node('h2', '', '相关推荐');
    const grid = node('div', 'fixed-related');
    const more = node('button', 'category');
    const reveal = node('button', 'category');
    side.append(heading, grid, more, reveal);
    let expanded = false,
      showAll = false,
      match;
    function paint() {
      const list = match ? items.filter((item) => !match(item)) : items;
      const hidden = items.length - list.length;
      const chosen = showAll ? items : list;
      const visible = expanded ? chosen : chosen.slice(0, 12);
      grid.replaceChildren(...visible.map((v) => card({ ...v, date: '' })));
      more.hidden = chosen.length <= 12;
      more.textContent = expanded ? '收起推荐' : '展开其余 ' + (chosen.length - 12) + ' 个推荐';
      more.setAttribute('aria-expanded', String(expanded));
      reveal.hidden = !hidden;
      reveal.textContent = showAll ? '恢复筛选' : '显示筛掉的 ' + hidden + ' 条';
      reveal.setAttribute('aria-pressed', String(showAll));
    }
    more.onclick = () => {
      expanded = !expanded;
      paint();
    };
    reveal.onclick = () => {
      showAll = !showAll;
      expanded = showAll;
      paint();
    };
    blRecommendations.watch(prefs, true, (matcher) => {
      match = matcher;
      showAll = false;
      paint();
    });
  }
  function discussion(container, aid, prefs, signal) {
    const heading = node('h2', '', '评论');
    const list = node('div', 'fixed-comments');
    const more = node('button', 'refresh', '加载评论');
    const note = node('span', 'status');
    container.append(heading, list, more, note);
    let page = 1;
    const seen = new Set();
    const portraits = new WeakMap();
    let theme = prefs.commentTheme;
    let faces = prefs.avatars;
    function updatePortrait(info) {
      const src = portraits.get(info);
      if (!src) return;
      const previous = info.querySelector('img');
      if (theme !== 'forum' || faces === false) {
        previous?.remove();
        return;
      }
      if (previous) return;
      const img = node('img');
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => img.remove();
      img.src = src;
      info.prepend(img);
    }
    function changeTheme(changes, area) {
      if (area !== 'local' || (!changes.commentTheme && !changes.avatars)) return;
      if (changes.commentTheme) theme = blPreference('commentTheme', changes.commentTheme.newValue);
      if (changes.avatars) faces = blPreference('avatars', changes.avatars.newValue);
      list.querySelectorAll('.comment-author').forEach(updatePortrait);
    }
    chrome.storage.onChanged.addListener(changeTheme);
    signal.addEventListener('abort', () => chrome.storage.onChanged.removeListener(changeTheme), {
      once: true
    });
    let filter;
    try {
      filter = blFilters(prefs.commentFilters);
    } catch {}
    function comment(row, nested = false) {
      const text = row?.content?.message;
      if (!numeric(row?.rpid) || seen.has(row.rpid) || typeof text !== 'string' || filter?.(text)) return;
      if (
        prefs.blockGoodsComments &&
        Object.values(row.content.jump_url || row.content.urls || {}).some((v) => {
          const data = v?.extra || v;
          return (
            data?.goods_cm_control === 1 ||
            data?.goods_item_id > 0 ||
            data?.goods_prefetched_cache ||
            v?.is_goods
          );
        })
      )
        return;
      seen.add(row.rpid);
      const item = node('div', nested ? 'fixed-reply' : 'fixed-comment');
      const author = row.member?.uname || '用户';
      const label = numeric(row.mid)
        ? link('https://space.bilibili.com/' + row.mid, author, true)
        : node('span', '', author);
      const region = row.reply_control?.location;
      const info = node('div', 'comment-author');
      info.append(label);
      const avatar = safeURL(
        String(row.member?.avatar || '').replace(/^http:/, 'https:'),
        /^i[012]\.hdslb\.com$/,
        /^\/bfs\/face\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i
      );
      if (avatar && !/[?#]/.test(avatar)) {
        portraits.set(info, avatar);
        updatePortrait(info);
      }
      if (Number.isSafeInteger(row.ctime) && row.ctime > 0 && row.ctime < 1e10) {
        const date = new Date(row.ctime * 1000);
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
        const time = node(
          'time',
          '',
          date.getFullYear() === new Date().getFullYear() ? stamp.slice(5) : stamp
        );
        time.dateTime = date.toISOString();
        time.title = stamp;
        info.append(time);
      }
      if (prefs.regions && typeof region === 'string') info.append(node('small', '', region));
      item.append(info, node('p', '', text));
      if (!nested && Array.isArray(row.replies)) {
        for (const reply of row.replies) {
          const child = comment(reply, true);
          if (child) item.append(child);
        }
      }
      return item;
    }
    async function load() {
      more.disabled = true;
      note.textContent = '正在读取…';
      try {
        const data = await blApi.get('v2/reply', { type: 1, oid: aid, pn: page, ps: 20, sort: 2 }, signal);
        if (signal.aborted) return;
        if (!Array.isArray(data.replies) && data.replies !== null) throw new Error();
        const rows = data.replies || [];
        const limit = Number(data.page?.count);
        for (const row of rows) {
          const item = comment(row);
          if (item) list.append(item);
        }
        more.hidden = !rows.length || (Number.isFinite(limit) ? page * 20 >= limit : rows.length < 20);
        more.textContent = '加载更多评论';
        note.textContent = list.childElementCount ? '' : '暂无可显示的评论';
        page++;
      } catch (error) {
        note.textContent = blApi.explain(error);
        more.textContent = '重试评论';
      } finally {
        more.disabled = false;
      }
    }
    more.onclick = load;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || signal.aborted) return;
        observer.disconnect();
        if (page === 1 && !more.disabled) load();
      },
      { rootMargin: '180px' }
    );
    observer.observe(heading);
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }
  // A single progressive MP4 uses the browser's own range requests and
  // decoder. Never join previews, synthesize media URLs or play encrypted data.
  function sources(data) {
    if (
      data?.is_drm ||
      data?.drm_type ||
      data?.drm_tech_type ||
      data?.is_preview ||
      !Array.isArray(data?.durl) ||
      data.durl.length !== 1
    )
      return [];
    const file = data.durl[0];
    const urls = [file?.url, ...(Array.isArray(file?.backup_url) ? file.backup_url : [])];
    return [
      ...new Set(
        urls
          .slice(0, 8)
          .map((url) =>
            safeURL(
              url,
              /^(?:[\w-]+\.)+bilivideo\.(?:com|cn|net)$|^upos-hz-mirrorakam\.akamaized\.net$/,
              /^\/(?:v\d+\/resource\/)?upgcxcode\/[\w./-]+\.mp4$/i
            )
          )
          .filter(Boolean)
      )
    ];
  }
  function player(view, part, area, signal) {
    const stage = node('div', 'fixed-stage');
    stage.id = 'bilibili-player';
    const video = node('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    const poster = safeURL(view.pic, /^i\d+\.hdslb\.com$/, /^\/bfs\//);
    if (poster) video.poster = poster;
    const layer = node('div', 'fixed-danmaku');
    layer.hidden = true;
    layer.setAttribute('aria-hidden', 'true');
    const tools = node('div', 'fixed-tools');
    const quality = node('select', 'duration-filter');
    quality.setAttribute('aria-label', '播放清晰度');
    quality.hidden = true;
    const danmaku = node('button', 'category', '开启弹幕');
    danmaku.setAttribute('aria-pressed', 'false');
    const full = node('button', 'category', '全屏');
    full.onclick = () => stage.requestFullscreen().catch(() => {});
    const note = node('span', 'status');
    note.setAttribute('role', 'status');
    stage.append(video, layer);
    tools.append(quality, danmaku, full, note);
    area.append(stage, tools);
    blFixedDanmaku(video, layer, danmaku, part.cid, signal);
    document.addEventListener(
      'bl-read-media-id',
      () => {
        document.dispatchEvent(new CustomEvent('bl-media-id', { detail: view.bvid + ':' + part.cid }));
      },
      { signal }
    );
    let session, currentQuality, stream;
    // Keep the last usable position across failed mirrors and a manual retry.
    // Assigning a new src resets currentTime, paused and playbackRate.
    let at = Number(params.get('t') || 0),
      resume = false,
      rate;
    function retry(text, qn) {
      const button = node('button', 'category', '重试');
      button.onclick = () => load(qn);
      note.replaceChildren(text, button, link(original.href, '原版播放'));
    }
    async function load(qn) {
      session?.abort();
      const ctrl = (session = new AbortController());
      const life = AbortSignal.any([ctrl.signal, signal]);
      note.textContent = '正在读取播放地址…';
      quality.disabled = true;
      try {
        const data = await blApi.get(
          'player/playurl',
          {
            bvid: view.bvid,
            cid: part.cid,
            qn,
            fnval: 1,
            fnver: 0,
            fourk: 0
          },
          life
        );
        if (life.aborted) return;
        const choices = sources(data);
        if (!choices.length) {
          note.replaceChildren('当前片源需要原站播放器。', link(original.href, '原版播放'));
          return;
        }
        const options = Array.isArray(data.accept_quality) ? data.accept_quality : [];
        currentQuality = Number(data.quality);
        quality.replaceChildren();
        for (const [index, n] of options.entries()) {
          if (!Number.isSafeInteger(n) || n < 1) continue;
          quality.add(new Option(String(data.accept_description?.[index] || n + 'P'), String(n)));
        }
        quality.value = String(currentQuality);
        quality.hidden = quality.selectedIndex < 0;
        stream?.abort();
        stream = new AbortController();
        const sourceSignal = AbortSignal.any([stream.signal, signal]);
        if (video.readyState >= HTMLMediaElement.HAVE_METADATA && !video.error) {
          at = video.currentTime;
          resume = !video.paused;
          rate = video.playbackRate;
        }
        let timer;
        sourceSignal.addEventListener('abort', () => clearTimeout(timer), { once: true });
        function useSource() {
          clearTimeout(timer);
          if (sourceSignal.aborted) return;
          const url = choices.shift();
          if (!url) {
            stream.abort();
            video.removeAttribute('src');
            video.load();
            return retry('播放地址暂不可用。', qn);
          }
          video.src = url;
          timer = setTimeout(() => {
            if (video.readyState === 0 && !sourceSignal.aborted) useSource();
          }, 15000);
        }
        video.addEventListener(
          'error',
          () => {
            if (video.currentTime > 0) at = video.currentTime;
            useSource();
          },
          { signal: sourceSignal }
        );
        video.addEventListener(
          'loadedmetadata',
          () => {
            clearTimeout(timer);
            if (Number.isFinite(at) && at > 0 && at < video.duration) video.currentTime = at;
            if (rate) video.playbackRate = rate;
            if (resume) video.play().catch(() => {});
            note.textContent = '';
          },
          { signal: sourceSignal }
        );
        video.addEventListener(
          'playing',
          () => {
            resume = true;
            rate = video.playbackRate;
          },
          { signal: sourceSignal }
        );
        video.addEventListener(
          'pause',
          () => {
            if (!video.error && video.readyState > 0) resume = false;
          },
          { signal: sourceSignal }
        );
        useSource();
      } catch (error) {
        if (!life.aborted) retry(blApi.explain(error), qn);
      } finally {
        if (!life.aborted) {
          if (currentQuality) quality.value = String(currentQuality);
          quality.disabled = false;
        }
      }
    }
    quality.onchange = () => load(Number(quality.value));
    load(64);
  }
  blStatic('watch', (_, prefs) => {
    const { shell, head, status } = blNavigation.layout(original.href, '原版播放');
    const body = node('div', 'fixed-watch');
    const left = node('div', 'fixed-primary');
    const side = node('aside');
    body.append(left, side);
    shell.append(head, status, body);
    blNavigation.mount(shell);
    let request;
    async function load() {
      request?.abort();
      const ctrl = (request = new AbortController());
      const { signal } = ctrl;
      status.textContent = '正在读取视频…';
      try {
        let view, recommendations;
        try {
          const detail = await blApi.get('web-interface/view/detail', identity, signal);
          view = detail.View;
          recommendations = detail.Related;
          if (!view) throw new Error();
        } catch (error) {
          if (signal.aborted || ['login', 'verify'].includes(error.message)) throw error;
          view = await blApi.get('web-interface/view', identity, signal);
        }
        if (signal.aborted) return;
        if (
          !/^BV[a-zA-Z0-9]{10}$/.test(view?.bvid) ||
          !numeric(view.aid) ||
          (id !== view.bvid && id !== 'av' + view.aid) ||
          !Array.isArray(view.pages) ||
          typeof view.title !== 'string'
        )
          throw new Error();
        const cid = params.get('cid');
        const page = Number(params.get('p') || 1);
        const part = view.pages.find(
          (p) => p && (cid && !params.has('p') ? String(p.cid) === cid : p.page === page)
        );
        if (
          !numeric(part?.cid) ||
          (cid && String(part.cid) !== cid) ||
          view.redirect_url ||
          view.rights?.is_stein_gate ||
          view.rights?.ugc_pay ||
          view.rights?.pay ||
          view.rights?.arc_pay
        ) {
          status.replaceChildren('此视频或分 P 需要在原站打开。', link(original.href, '原版播放'));
          return;
        }
        document.title = view.title;
        status.textContent = '';
        const title = node('h1', '', view.title);
        const info = node('div', 'fixed-info');
        if (numeric(view.owner?.mid))
          info.append(link('https://space.bilibili.com/' + view.owner.mid, view.owner.name, true));
        if (Number.isFinite(view.stat?.view))
          info.append(node('span', '', view.stat.view.toLocaleString('zh-CN') + ' 次播放'));
        info.append(node('span', '', view.bvid));
        left.replaceChildren(title, info);
        side.replaceChildren();
        player(view, part, left, signal);
        if (view.desc) {
          const desc = node('details', 'fixed-desc');
          desc.append(node('summary', '', '视频简介'), node('p', '', view.desc));
          left.append(desc);
        }
        pageParts(view, side, part);
        if (!prefs.focus) {
          related(recommendations, side, prefs);
          discussion(left, view.aid, prefs, signal);
        }
        if (!side.children.length) side.remove();
      } catch (error) {
        if (signal.aborted) return;
        const retry = node('button', 'category', '重试');
        retry.onclick = load;
        status.replaceChildren(blApi.explain(error), retry, link(original.href, '原版播放'));
      }
    }
    load();
  });
})();
