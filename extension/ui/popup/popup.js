const boxes = [...document.querySelectorAll('input[type=checkbox]')];
const power = document.querySelector('#enabled');
const statusLine = document.querySelector('footer span');
const reset = document.querySelector('footer button');
const fieldset = document.querySelector('fieldset');
let current = { ...blDefaults };
let busy = false;
let outdated = false;

function paint(state) {
  current = { ...blDefaults, ...state };
  const theme = blThemes.includes(current.theme) ? current.theme : 'night';
  document.documentElement.dataset.theme = theme;
  for (const radio of document.querySelectorAll('input[name=theme]')) radio.checked = radio.value === theme;
  for (const box of boxes) box.checked = Boolean(current[box.id]);
  document.querySelector('#avatars').checked = current.avatars ?? current.commentTheme === 'forum';
  const livePlayer = document.querySelector('#livePlayer');
  livePlayer.checked = current.live && (current.livePlayer || current.fixed);
  livePlayer.disabled = !current.live || current.fixed;
  document.querySelector('#power').textContent = current.enabled ? '已启用' : '已暂停';
}
function lock(value) {
  busy = value;
  power.disabled = reset.disabled = fieldset.disabled = value;
}
async function init() {
  try {
    const [prefs, disk] = await Promise.all([
      blReadSettings(),
      fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => null)
    ]);
    outdated = !!disk && disk.version !== chrome.runtime.getManifest().version;
    paint(prefs);
    if (outdated) statusLine.textContent = '文件已更新，请在扩展管理页重新加载';
  } catch {
    paint(blDefaults);
    statusLine.textContent = '读取失败，已显示默认值，请重新加载扩展';
  } finally {
    lock(false);
  }
}
async function save(patch, restore = false) {
  if (busy) return;
  lock(true);
  let before,
    synced = false;
  try {
    before = await blReadSettings();
    const next = restore ? { ...blDefaults } : { ...before, ...patch };
    if (restore || ['enabled', ...blRuleKeys].some((k) => before[k] !== next[k])) {
      await blSyncRules(next);
      synced = true;
    }
    await chrome.storage.local.set(restore ? { ...next, speed: null } : patch);
    paint(next);
    statusLine.textContent = outdated
      ? '请在扩展管理页重新加载新版'
      : 'fixed' in patch
        ? patch.fixed
          ? '刷新后使用固定界面，互动请点原版'
          : '已关闭固定界面，请刷新页面'
        : patch.theme
          ? '外观已切换'
          : 'skipSponsors' in patch
            ? '片段设置已生效'
            : 'avatars' in patch
              ? '评论头像设置已生效'
              : 'fullscreenProgress' in patch || 'fullscreenHeatmap' in patch
                ? '全屏设置已生效'
                : '已保存，请刷新 B 站页面';
  } catch {
    if (synced) await blSyncRules(before).catch(() => {});
    paint(before || current);
    statusLine.textContent = '保存失败，请在扩展管理页重新加载';
  } finally {
    lock(false);
  }
}
document.addEventListener('change', (e) => {
  const el = e.target;
  save(el.name === 'theme' ? { theme: el.value } : { [el.id]: el.checked });
});
reset.onclick = () => save({}, true);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || busy) return;
  const patch = {};
  for (const key of Object.keys(blDefaults))
    if (changes[key]) patch[key] = changes[key].newValue ?? blDefaults[key];
  if (Object.keys(patch).length) paint({ ...current, ...patch });
});
document.querySelector('#segment-options').onclick = () =>
  chrome.tabs.create({ url: chrome.runtime.getURL(chrome.runtime.getManifest().options_page) + '#segments' });
document.querySelector('#more').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = chrome.runtime.getURL(chrome.runtime.getManifest().options_page);
  await chrome.tabs.create({ url: url + '#' + (tab?.id || '') });
};
init();
