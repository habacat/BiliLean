const blFrequencies = Object.freeze([31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]);
const blDefaults = Object.freeze({
  enabled: true,
  theme: 'night',
  feedDevice: 'web',
  feedBatches: 1,
  feedLayout: 'standard',
  feedRules: Object.freeze({
    minSeconds: 0,
    minViews: 0,
    titles: '',
    authors: '',
    keepFollowed: true,
    related: false
  }),
  mutedCreators: Object.freeze([]),
  home: true,
  fixed: false,
  episodeLayout: true,
  episodeRecommendations: false,
  episodeShare: false,
  episodeChannel: false,
  commentTheme: 'standard',
  doubleClickDelay: 500,
  previewRange: true,
  live: true,
  livePlayer: true,
  liveChat: true,
  search: true,
  searchSuggestions: true,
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
  episodeCommunity: true,
  segmentRules: Object.freeze({}),
  segmentMarkers: true,
  segmentEditor: true,
  // Unset follows the video comment theme. A saved switch always wins.
  avatars: null,
  regions: true,
  pauseWhenHidden: false,
  fullscreenProgress: true,
  fullscreenHeatmap: true,
  headerItems: Object.freeze({
    anime: true,
    live: false,
    game: false,
    shop: false,
    manga: false,
    match: false,
    app: false,
    vip: false,
    message: true,
    dynamic: true,
    fav: true,
    history: true,
    creation: false,
    upload: false
  }),
  cdn: 'auto',
  blockGoodsComments: true,
  blockGoodsFeed: true,
  commentFilters: '',
  holdSpace: true,
  holdRate: 2.5,
  equalizer: false,
  leveling: 'off',
  eqBands: Object.freeze(blFrequencies.map(() => 0)),
  eqPreamp: 0,
  downloadTools: true,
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
// Storage can contain partial objects from older versions. Use the same
// bounds at startup and when another extension page changes a preference.
function blPreference(key, value) {
  const fallback = blDefaults[key];
  if (key === 'avatars') return typeof value === 'boolean' ? value : null;
  const gain = (n) => (Number.isFinite(n) ? Math.min(12, Math.max(-12, n)) : 0);
  if (key === 'feedRules') {
    const result = { ...fallback };
    for (const [id, def] of Object.entries(fallback)) {
      const v = value?.[id];
      if (typeof def === 'boolean' && typeof v === 'boolean') result[id] = v;
      if (typeof def === 'string' && typeof v === 'string' && v.length <= 13000) result[id] = v;
      if (
        typeof def === 'number' &&
        Number.isSafeInteger(v) &&
        v >= 0 &&
        v <= (id === 'minSeconds' ? 86400 : 1e9)
      )
        result[id] = v;
    }
    return result;
  }
  if (key === 'mutedCreators') {
    if (!Array.isArray(value)) return [];
    const creators = new Map();
    for (const item of value.slice(0, 500)) {
      if (typeof item?.uid !== 'string' || !/^[1-9]\d{0,19}$/.test(item.uid)) continue;
      creators.set(item.uid, {
        uid: item.uid,
        name: typeof item.name === 'string' ? item.name.slice(0, 80) : ''
      });
    }
    return [...creators.values()];
  }
  if (key === 'headerItems')
    return Object.fromEntries(
      Object.entries(fallback).map(([id, def]) => [id, typeof value?.[id] === 'boolean' ? value[id] : def])
    );
  if (key === 'eqBands') return blFrequencies.map((_, i) => gain(value?.[i]));
  if (key === 'eqPreamp') return gain(value);
  if (key === 'holdRate')
    return Number.isFinite(value) && value >= 1.25 && value <= 4 && Number.isInteger(value * 4)
      ? value
      : fallback;
  if (key === 'leveling') return ['off', 'normal', 'night'].includes(value) ? value : fallback;
  if (key === 'commentTheme')
    return ['standard', 'forum', 'compact', 'reading'].includes(value) ? value : fallback;
  if (key === 'doubleClickDelay') return [300, 400, 500, 650, 800].includes(value) ? value : fallback;
  if (key === 'theme') return blThemes.includes(value) ? value : fallback;
  return typeof value === typeof fallback ? value : fallback;
}
async function blReadSettings(extra = {}, recommendations = true) {
  // v1.2 stored a boolean palette and enabled background pausing implicitly.
  // Only the new, explicit opt-in is allowed to pause a hidden player.
  const defaults = {
    ...extra,
    ...blDefaults,
    theme: null,
    dark: true
  };
  if (!recommendations) {
    delete defaults.feedRules;
    delete defaults.mutedCreators;
  }
  const { dark, ...prefs } = await chrome.storage.local.get(defaults);
  if (!blThemes.includes(prefs.theme)) prefs.theme = dark ? 'night' : 'day';
  for (const key of Object.keys(blDefaults)) if (key in prefs) prefs[key] = blPreference(key, prefs[key]);
  return prefs;
}

const blRuleKeys = [
  'home',
  'search',
  'history',
  'space',
  'feed',
  'fixed',
  'live',
  'livePlayer',
  'ads',
  'reduceReports'
];
async function blSyncRules(state) {
  const flags = {
    ...state,
    cleanLinks: true,
    fixedSpace: state.fixed && state.space,
    livePlayer: state.live && (state.fixed || state.livePlayer),
    fixedFeed: state.fixed && state.feed
  };
  const managed = chrome.runtime.getManifest().declarative_net_request.rule_resources.map((r) => r.id);
  const enableRulesetIds = managed.filter((key) => state.enabled && flags[key]);
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds,
    disableRulesetIds: managed.filter((key) => !enableRulesetIds.includes(key))
  });
}
