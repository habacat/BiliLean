// Both Bilibili tracks have their own width and containing block. Mount
// percentage markers inside each schedule so zoom and fullscreen stay native.
function blSegmentTimeline(session, submitted) {
  const { v, area, signal, play, verify } = session;
  const { node } = blCards;
  const { types, time } = blSegmentConfig;
  const fixed = area.classList.contains('fixed-stage');
  const stop = (e) => e.stopPropagation();
  function button(label, click, style) {
    const el = node('button', style, label);
    el.type = 'button';
    el.addEventListener('click', (e) => {
      stop(e);
      if (e.isTrusted && verify()) click(e);
    });
    return el;
  }
  function label(row) {
    return (
      types[row.category][0] + (row.action === 'mute' && row.category !== 'jumpscare' ? '（静音建议）' : '')
    );
  }
  function interval(row) {
    return time(row.start) + (row.action === 'poi' ? '' : ' – ' + time(row.end));
  }
  let editor, draft, tracks, hover, hosts, playing, panelLife, hovered;
  let progressBar;
  const boundary = node('span', 'bl-trial-boundary');
  const limit = node('span', 'bl-trial-label');
  function trialText(locked = false) {
    const timeLabel = time(session.trialEnd);
    if (!locked) return '试看至 ' + timeLabel;
    const vip =
      area.querySelector('[data-testid="tryPromptBar-btn-vip"]') ||
      document
        .querySelector('.plp-r [class*="EpisodeVirtualList_active"] [class*="Badge"]')
        ?.textContent.includes('会员');
    return timeLabel + (vip ? ' 后需大会员' : ' 后需解锁');
  }
  function resetHover() {
    hover?.remove();
    if (session.trialEnd && progressBar) {
      limit.textContent = trialText();
      limit.style.removeProperty('left');
      delete limit.dataset.locked;
    }
  }
  const rail = node('div', 'bl-segment-rail');
  const cursor = node('i', 'bl-segment-cursor');
  const open = button('', toggle, 'bl-segment-open');
  const panel = node('div', 'bl-segment-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '视频片段');
  const heading = node('div', 'bl-segment-heading');
  const title = node('strong');
  const closeButton = button('×', () => close(true));
  closeButton.setAttribute('aria-label', '关闭片段面板');
  const body = node('div', 'bl-segment-body');
  heading.append(title, closeButton);
  panel.append(heading, body);
  open.setAttribute('aria-expanded', 'false');
  open.setAttribute('aria-haspopup', 'dialog');
  for (const event of ['pointerdown', 'mousedown', 'click', 'dblclick', 'keyup'])
    panel.addEventListener(event, stop);
  panel.addEventListener('keydown', (e) => {
    stop(e);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    }
  });
  function exitEditor() {
    if (!editor) return;
    editor.stopPreview();
    draft = editor = null;
    play.edit(false);
    draw();
  }
  function close(focus = false) {
    panelLife?.abort();
    panel.remove();
    open.setAttribute('aria-expanded', 'false');
    exitEditor();
    if (focus && open.isConnected) open.focus({ preventScroll: true });
  }
  function edit() {
    play.edit(true);
    title.textContent = '标记片段';
    const active = blSegmentEditor(session, {
      button,
      close: () => {
        exitEditor();
        list();
      },
      showDraft: (value) => {
        draft = value;
        draw();
      },
      saved: (value) => {
        if (editor === active) exitEditor();
        submitted(value);
        if (panel.isConnected && !editor) list('已提交到社区');
      }
    });
    editor = active;
    body.replaceChildren(editor.root);
  }
  function list(feedback) {
    title.textContent = '视频片段';
    const rows = node('div', 'bl-segment-list');
    for (const row of session.ranges) {
      const item = button('', () => {
        close();
        play.watch(row);
      });
      const swatch = node('i');
      swatch.style.backgroundColor = session.rules[row.category].color;
      item.append(swatch, node('span', '', label(row)), node('span', '', interval(row)));
      item.title = '从 ' + time(row.start, true) + ' 开始看';
      rows.append(item);
    }
    if (!rows.childElementCount)
      rows.append(
        node(
          'div',
          'bl-segment-help',
          session.loading ? '正在查询社区片段…' : session.failed ? '暂时无法读取社区片段' : '暂无可显示的片段'
        )
      );
    body.replaceChildren(rows);
    if (feedback) {
      const result = node('div', 'bl-segment-status', feedback);
      result.setAttribute('role', 'status');
      body.append(result);
    }
    if (session.editable) body.append(button('标记片段', edit, 'bl-segment-add'));
  }
  function toggle() {
    if (panel.isConnected) return close();
    list();
    area.append(panel);
    open.setAttribute('aria-expanded', 'true');
    panelLife = new AbortController();
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!panel.contains(e.target) && !open.contains(e.target) && !editor) close();
      },
      { capture: true, signal: panelLife.signal }
    );
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !panel.contains(e.target)) close();
      },
      { signal: panelLife.signal }
    );
  }
  function hit(e) {
    if (!session.trialEnd && (!session.markers || !session.ranges.length)) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const ratio = (e.clientX - box.left) / box.width;
    const t = ratio * session.scale;
    if (session.trialEnd) {
      const locked = t >= session.trialEnd;
      if (limit.dataset.locked !== String(locked)) {
        limit.dataset.locked = String(locked);
        limit.textContent = trialText(locked);
      }
      // Leave the native scrub preview and its timestamp unobstructed.
      const width = 134;
      const anchor = Math.min(box.width - width, (session.trialEnd * box.width) / session.scale);
      const x = ratio * box.width;
      const near = x > anchor - 88 && x < anchor + width + 88;
      const offset = x < box.width / 2 ? Math.min(box.width - width, x + 109) : Math.max(0, x - 109 - width);
      limit.style.left = Math.max(0, near ? offset : anchor) + 'px';
      if (locked || !session.markers || !session.ranges.length) return hover.remove();
    }
    // Points are drawn above intervals. Otherwise the last painted bar wins.
    const row =
      session.ranges.find(
        (r) => r.action === 'poi' && (Math.abs(r.start - t) * box.width) / session.scale <= 4
      ) || session.ranges.findLast((r) => r.start <= t && t < r.end);
    if (!row) return hover.remove();
    if (hovered !== row) {
      hovered = row;
      hover.textContent = label(row) + '　' + interval(row);
      hover.style.setProperty('--bl-segment-color', session.rules[row.category].color);
    }
    const x = ratio * box.width;
    hover.style.left = Math.max(0, Math.min(box.width - 215, x + (ratio < 0.5 ? 96 : -300))) + 'px';
    if (!hover.isConnected) e.currentTarget.append(hover);
  }
  function draw() {
    if (!tracks) return;
    hover?.remove();
    hovered = null;
    boundary.remove();
    limit.remove();
    if (session.trialEnd && progressBar) {
      boundary.style.left = (100 * session.trialEnd) / session.scale + '%';
      limit.style.setProperty('--bl-trial-end', boundary.style.left);
      resetHover();
      progressBar.append(boundary, limit);
    }
    for (const track of tracks) {
      track.replaceChildren();
      if (session.trialEnd) {
        const locked = node('span', 'bl-trial-locked');
        locked.style.left = (100 * session.trialEnd) / session.scale + '%';
        track.append(locked);
      }
      if (!session.markers || !Number.isFinite(session.scale) || session.scale <= 0) continue;
      for (const row of draft ? [...session.ranges, draft] : session.ranges) {
        const bar = node('i', row === draft ? 'bl-segment-draft' : '');
        bar.dataset.category = row.category;
        bar.style.backgroundColor = session.rules[row.category].color;
        bar.style.left = (100 * row.start) / session.scale + '%';
        bar.style.width = (100 * (row.end - row.start)) / session.scale + '%';
        if (row.action === 'poi') bar.classList.add('bl-segment-point');
        track.append(bar);
      }
    }
    if (fixed) {
      rail.hidden = !tracks[0]?.childElementCount;
      progress();
    }
  }
  function progress() {
    if (!rail.hidden && v.duration) cursor.style.left = (100 * v.currentTime) / v.duration + '%';
  }
  function unmount() {
    playing?.abort();
    observer.disconnect();
    for (const track of tracks || []) track.remove();
    boundary.remove();
    limit.remove();
    hover?.remove();
    rail.remove();
    open.remove();
  }
  const additions =
    '.bpx-player-control-wrap,.bpx-player-control-entity,.bpx-player-control-bottom-left,.bpx-player-progress,.bpx-player-shadow-progress-area,.bpx-player-progress-schedule';
  const observer = new MutationObserver((records) => {
    if (!v.isConnected || !area.contains(v)) return session.abort();
    if (
      hosts.some((h) => !area.contains(h)) ||
      tracks.some((t) => !t.isConnected) ||
      !open.isConnected ||
      (session.trialEnd && progressBar && (!boundary.isConnected || !limit.isConnected)) ||
      (!fixed &&
        records.some((r) =>
          [...r.addedNodes].some(
            (el) => el instanceof Element && (el.matches(additions) || el.querySelector(additions))
          )
        ))
    )
      mount();
  });
  function mount() {
    unmount();
    // Some player revisions clone the old toolbar when changing modes.
    // Discard inert copies of our own nodes before binding the replacement.
    for (const copy of area.querySelectorAll(
      '.bl-segment-open,.bl-segment-track,.bl-segment-hover,.bl-trial-boundary,.bl-trial-label'
    ))
      copy.remove();
    playing = new AbortController();
    const life = { signal: playing.signal };
    let parent, schedules;
    if (fixed) {
      parent = area;
      rail.append(cursor);
      area.append(rail);
      schedules = [rail];
      v.addEventListener('timeupdate', progress, life);
      v.addEventListener('seeked', progress, life);
    } else {
      const controls = area.querySelector('.bpx-player-control-wrap');
      parent = controls?.querySelector('.bpx-player-control-bottom-left') || area;
      const normal = controls?.querySelector('.bpx-player-progress-area .bpx-player-progress');
      progressBar = normal;
      const edge = controls?.querySelector('.bpx-player-shadow-progress-area');
      schedules = [normal, edge]
        .filter(Boolean)
        .map((el) => el.querySelector('.bpx-player-progress-schedule') || el);
      if (normal) {
        hover = node('span', 'bl-segment-hover');
        normal.addEventListener('pointermove', hit, life);
        normal.addEventListener('pointerleave', resetHover, life);
      }
    }
    open.classList.toggle('bl-segment-floating', parent === area);
    parent.append(open);
    tracks = schedules.map((host) => {
      const track = node('span', 'bl-segment-track');
      track.setAttribute('aria-hidden', 'true');
      host.append(track);
      return track;
    });
    hosts = [parent, ...schedules];
    // Observe structural boundaries only, never the comments or danmaku tree.
    const parents = new Set([area]);
    for (const host of [
      ...hosts,
      v.parentElement,
      area.querySelector('.bpx-player-control-wrap'),
      area.querySelector('.bpx-player-control-entity')
    ]) {
      for (let el = host; el && el !== area && area.contains(el); el = el.parentElement) parents.add(el);
    }
    for (const el of parents) observer.observe(el, { childList: true });
    draw();
  }
  function update() {
    const count = session.ranges.length;
    const available = Number.isFinite(v.duration) && v.duration > 0;
    if (editor && !session.editable) close();
    open.hidden = !available || (!session.editable && !count);
    open.textContent = count ? '片段 ' + count : '片段';
    open.title = session.editable ? '查看或标记视频片段' : '查看视频片段';
    if (!tracks) mount();
    else draw();
    if (panel.isConnected && !editor) list();
    if (open.hidden) close();
  }
  signal.addEventListener(
    'abort',
    () => {
      editor?.stopPreview();
      panelLife?.abort();
      panel.remove();
      unmount();
    },
    { once: true }
  );
  return { update };
}
