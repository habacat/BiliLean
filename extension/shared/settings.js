const blDefaults = Object.freeze({
  enabled: true,
  theme: 'night',
  feedDevice: 'web',
  feedBatches: 1,
  feedLayout: 'standard',
  home: true,
  search: true,
  history: true,
  feed: true,
  space: true,
  ads: true,
  reduceReports: true,
  preview: true,
  defer: true,
  autoplay: true,
  efficientCodec: true,
  skipSponsors: true,
  avatars: false,
  regions: true,
  pauseWhenHidden: false,
  keys: true,
  focus: false
});

// A page may outlive the extension instance that injected it. A disconnected
// Chrome API can throw synchronously, before any Promise.catch is installed.
function blConnected() {
  try {
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
}
async function blMessage(message) {
  if (!blConnected()) return;
  return chrome.runtime.sendMessage(message);
}
async function blStore(values) {
  if (!blConnected()) return false;
  await chrome.storage.local.set(values);
  return true;
}
function blReport(error) {
  if (blConnected() && !/Extension context invalidated/i.test(String(error))) console.warn('轻映', error);
}

const blThemes = ['day', 'night', 'gray'];
async function blReadSettings(extra = {}) {
  // v1.2 stored a boolean palette and enabled background pausing implicitly.
  // Only the new, explicit opt-in is allowed to pause a hidden player.
  const { dark, ...prefs } = await chrome.storage.local.get({
    ...extra,
    ...blDefaults,
    theme: null,
    dark: true
  });
  if (!blThemes.includes(prefs.theme)) prefs.theme = dark ? 'night' : 'day';
  for (const key of Object.keys(blDefaults)) {
    if (typeof blDefaults[key] === 'boolean' && typeof prefs[key] !== 'boolean') prefs[key] = blDefaults[key];
  }
  return prefs;
}

const blRuleKeys = ['home', 'search', 'history', 'space', 'ads', 'reduceReports'];
async function blSyncRules(state) {
  const managed = chrome.runtime
    .getManifest()
    .declarative_net_request.rule_resources.map((r) => r.id)
    .filter((id) => id === 'cleanLinks' || blRuleKeys.includes(id));
  const enableRulesetIds = managed.filter((key) => state.enabled && (key === 'cleanLinks' || state[key]));
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds,
    disableRulesetIds: managed.filter((key) => !enableRulesetIds.includes(key))
  });
}
