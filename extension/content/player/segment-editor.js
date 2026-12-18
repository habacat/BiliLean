// Drafts live in this player only. Preview, capturing a boundary and closing
// the editor never contact the community.
function blSegmentEditor(session, { button, showDraft, close, saved }) {
  const { node } = blCards;
  const { types, supports, draftError, time } = blSegmentConfig;
  const { v, bvid, cid } = session;
  const root = node('div', 'bl-segment-editor');
  const category = node('select');
  category.setAttribute('aria-label', '片段类型');
  for (const [key, [name]] of Object.entries(types)) {
    if (supports(key, 'skip')) category.add(new Option(name, key));
  }
  const help = node('div', 'bl-segment-help');
  const status = node('div', 'bl-segment-status');
  status.setAttribute('role', 'status');
  const controls = node('div', 'bl-segment-fields');
  const actions = node('div', 'bl-segment-actions');
  let preview,
    busy = false;
  function parse(value) {
    const text = value.trim().replaceAll('：', ':');
    if (!/^(?:\d+:)?(?:\d+:)?\d+(?:\.\d{1,3})?$/.test(text)) return NaN;
    const parts = text.split(':').map(Number);
    if (parts.slice(1).some((n) => n >= 60)) return NaN;
    return Math.round(parts.reduce((total, n) => total * 60 + n, 0) * 1000) / 1000;
  }
  function field(name) {
    const box = node('div');
    const input = node('input');
    input.type = 'text';
    input.maxLength = 16;
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.placeholder = '00:00.000';
    input.setAttribute('aria-label', name);
    input.oninput = change;
    const label = node('label', '', name);
    const capture = button('取当前', () => {
      input.value = time(v.currentTime, true);
      change();
    });
    capture.setAttribute('aria-label', '用当前时间设为' + name);
    label.append(input);
    box.append(label, capture);
    controls.append(box);
    return input;
  }
  const start = field('起点'),
    end = field('终点');
  start.value = time(v.currentTime, true);
  function read() {
    return {
      category: category.value,
      start: parse(start.value),
      end: parse(end.value),
      duration: Math.round(v.duration * 1000) / 1000
    };
  }
  function validate(draft) {
    const error = draftError(draft);
    if (error) return error;
    if (
      session.all.some(
        (r) =>
          r.category === draft.category &&
          r.action === 'skip' &&
          Math.abs(r.start - draft.start) < 0.5 &&
          Math.abs(r.end - draft.end) < 0.5
      )
    )
      return '已有相同标记，请勿重复投稿';
    return '';
  }
  function stopPreview() {
    if (preview) status.textContent = '';
    preview?.abort();
    preview = null;
    previewButton.textContent = '预览跳过';
  }
  function change() {
    stopPreview();
    const draft = read();
    help.textContent = types[category.value]?.[2] || '';
    status.textContent = '';
    const error = draftError(draft);
    if (end.value && error) status.textContent = error;
    showDraft(error ? null : draft);
  }
  function playPreview() {
    if (preview) {
      stopPreview();
      v.pause();
      return;
    }
    const draft = read();
    const error = draftError(draft);
    if (error) {
      status.textContent = error;
      return;
    }
    const ctrl = (preview = new AbortController());
    const { signal } = ctrl;
    let timer;
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    const jump = () => {
      clearTimeout(timer);
      if (v.seeking || v.paused || signal.aborted) return;
      const remaining = draft.start - v.currentTime;
      if (remaining > 0) {
        timer = setTimeout(jump, Math.max(15, (remaining * 1000) / v.playbackRate));
        return;
      }
      stopPreview();
      if (session.verify() && v.currentTime < draft.end) {
        v.currentTime = draft.end;
        status.textContent = '已预览跳过，可调整时间后再试';
      }
    };
    previewButton.textContent = '停止预览';
    status.textContent = '正在预览，不会提交';
    v.currentTime = Math.max(0, draft.start - 2);
    for (const event of ['playing', 'ratechange', 'seeked']) v.addEventListener(event, jump, { signal });
    v.addEventListener('pause', stopPreview, { signal });
    v.addEventListener('ended', stopPreview, { signal });
    v.play().catch(() => {
      if (signal.aborted) return;
      stopPreview();
      status.textContent = '请先播放视频再预览';
    });
  }
  async function submit(event) {
    if (!event.isTrusted || busy || !session.verify()) return;
    stopPreview();
    const draft = read();
    const error = validate(draft);
    if (error || session.loading) {
      status.textContent = error || '正在核对已有标记，请稍后再试';
      return;
    }
    // A native confirmation keeps the reviewed values separate from page DOM.
    const summary = `${types[draft.category][0]}  ${time(draft.start, true)} – ${time(draft.end, true)}`;
    if (
      !window.confirm(
        `确认公开提交到 ReBSB 社区（bsb.prts.cc）？\n\n${summary}\n${bvid}  CID ${cid}  时长 ${time(draft.duration, true)}\n\n同时发送轻映版本和本机随机生成的贡献者 ID。不携带 B 站账号或 Cookie。`
      )
    )
      return;
    if (!session.verify() || !root.isConnected || !session.editable || draft.duration !== read().duration)
      return;
    busy = true;
    for (const el of root.querySelectorAll('input, select, button')) el.disabled = true;
    status.textContent = '正在提交…';
    const result = await blMessage({ type: 'submitSegment', bvid, cid, ...draft }).catch(() => null);
    if (!session.verify()) return;
    if (result === 'saved') return saved(draft);
    if (!root.isConnected) return;
    const errors = {
      disabled: '投稿已关闭，未提交',
      duplicate: '社区已有相同标记，请勿重复提交',
      invalid: '请核对分 P、分类和时间范围',
      busy: '提交过于频繁，请稍后再试',
      rejected: '社区未接受此标记，请核对分类和范围'
    };
    busy = false;
    for (const el of root.querySelectorAll('input, select, button')) el.disabled = false;
    status.textContent = errors[result] || '未能确认提交结果，请先查看社区标记，避免重复投稿';
  }
  const previewButton = button('预览跳过', playPreview);
  const submitButton = button('提交到社区', submit, 'bl-segment-primary');
  actions.append(button('取消', close), previewButton, submitButton);
  root.append(category, help, controls, status, actions);
  category.onchange = change;
  change();
  return { root, stopPreview };
}
