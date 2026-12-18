importScripts('../shared/settings.js', '../shared/links.js', '../shared/segments.js', 'segments-api.js');
const dnr = chrome.declarativeNetRequest;
chrome.runtime.onInstalled.addListener(async () => {
  const state = await blReadSettings();
  await chrome.storage.local.set({ theme: state.theme });
  await chrome.storage.local.remove(['dark', 'pause']);
  await blSyncRules(state);
});
chrome.runtime.onStartup.addListener(async () => blSyncRules(await blReadSettings()));

// Request a device-specific feed only after selection. Strip app-only playback
// URLs, tracking data, banners, live rooms and non-video cards in the worker.
const feedRequests = new Map();
async function deviceFeed(tabId, device, refresh, cursor) {
  feedRequests.get(tabId)?.abort();
  const ctrl = new AbortController();
  feedRequests.set(tabId, ctrl);
  try {
    const url = new URL('https://app.bilibili.com/x/v2/feed/index');
    url.search = new URLSearchParams({
      mobi_app: device,
      build: '8020000',
      idx: cursor || (refresh ? Math.floor(Date.now() / 1000) : 0),
      pull: cursor ? '0' : '1'
    });
    const response = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(9000)])
    });
    if (!response.ok) return null;
    const { code, data } = await response.json();
    if (code !== 0 || !Array.isArray(data?.items)) return null;
    const rows = [];
    for (const item of data.items) {
      if (
        item?.goto !== 'av' ||
        (item.card_goto && item.card_goto !== 'av') ||
        item.ad_info ||
        item.is_ad ||
        item.cm_info ||
        /banner|advert|^ad_/.test(item.card_type)
      )
        continue;
      const aid = String(item.args?.aid || item.player_args?.aid || item.param || '');
      if (!/^[1-9]\d{0,17}$/.test(aid) || typeof item.title !== 'string') continue;
      // iPad puts duration first and labels views in the second slot.
      const views = [item.cover_left_text_1, item.cover_left_text_2].find(
        (text, i) =>
          typeof text === 'string' &&
          (/^(?:[\d.,]+[万亿]?)(?:观看|播放|次播放)$/.test(text) ||
            (item['cover_left_icon_' + (i + 1)] === 1 && /^[\d.,]+[万亿]?$/.test(text)))
      );
      rows.push({
        aid,
        title: item.title,
        pic: item.cover,
        author: typeof item.args?.up_name === 'string' ? item.args.up_name : '',
        mid: String(item.args?.up_id || ''),
        duration: Number(item.player_args?.duration) || 0,
        reason: [item.bottom_rcmd_reason, item.top_rcmd_reason, item.rcmd_reason?.content].find(
          (v) => v === '已关注' || v === '新关注'
        ),
        views: views?.replace(/(?:观看|次播放|播放)$/, '') || ''
      });
    }
    const last = Number(data.items.at(-1)?.idx);
    return { rows, cursor: Number.isSafeInteger(last) && last > 0 && last !== cursor ? last : 0 };
  } finally {
    if (feedRequests.get(tabId) === ctrl) feedRequests.delete(tabId);
  }
}

// The popup writes through extension storage. Content scripts request only scoped actions.
let pending = Promise.resolve();
// Serialize per-creator edits so two open recommendation grids cannot
// overwrite each other's updates. Never make a Bilibili account change.
async function editCreator({ uid, name, mute }) {
  const data = await chrome.storage.local.get({ enabled: true, mutedCreators: [] });
  if (!data.enabled && mute) return 'paused';
  const list = blPreference('mutedCreators', data.mutedCreators);
  const index = list.findIndex((item) => item.uid === uid);
  if (mute) {
    if (index >= 0) return 'unchanged';
    if (list.length >= 500) return 'full';
    list.unshift({ uid, name: name.trim().slice(0, 80) });
  } else {
    if (index < 0) return 'unchanged';
    list.splice(index, 1);
  }
  await chrome.storage.local.set({ mutedCreators: list });
  return 'saved';
}
// Short session handoff from a video to its UP's space. No account history on disk.
const upCacheKey = 'recentUpComments';
const recent = (rows) => (rows || []).filter((r) => r.expires > Date.now());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.regions?.newValue === false || changes.enabled?.newValue === false))
    chrome.storage.session.remove(upCacheKey);
});
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  const home =
    sender.frameId === 0 &&
    sender.tab?.id > 0 &&
    sender.origin === 'https://www.bilibili.com' &&
    new URL(sender.url).pathname === '/';
  if (msg.type === 'feedSettings' && home) {
    chrome.tabs
      .create({ url: chrome.runtime.getURL(chrome.runtime.getManifest().options_page) + '#recommend' })
      .then(
        () => respond(true),
        () => respond(false)
      );
    return true;
  }
  if (
    msg.type === 'editCreator' &&
    (home ||
      (!msg.mute &&
        sender.url?.split('#')[0] === chrome.runtime.getURL(chrome.runtime.getManifest().options_page))) &&
    typeof msg.uid === 'string' &&
    /^[1-9]\d{0,19}$/.test(msg.uid) &&
    typeof msg.mute === 'boolean' &&
    (!msg.mute || typeof msg.name === 'string')
  ) {
    pending = pending.then(() => editCreator(msg)).then(respond, () => respond('error'));
    return true;
  }
  if (
    (msg.type === 'sponsors' || msg.type === 'submitSegment') &&
    sender.frameId === 0 &&
    sender.tab?.id > 0 &&
    sender.origin === 'https://www.bilibili.com' &&
    /^https:\/\/www\.bilibili\.com\/(?:(?:video|list)\/|bangumi\/play\/(?:ep|ss)\d+\/?(?:[?#]|$))/.test(
      sender.url
    ) &&
    typeof msg.bvid === 'string' &&
    /^BV[a-zA-Z0-9]{10}$/.test(msg.bvid) &&
    typeof msg.cid === 'string' &&
    /^[1-9]\d{0,18}$/.test(msg.cid)
  ) {
    const submit = msg.type === 'submitSegment';
    const id = new URL(sender.url).pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10})(?:\/|$)/)?.[1];
    if (submit && id && msg.bvid !== id) return false;
    chrome.storage.local
      .get({ enabled: true, skipSponsors: true, segmentEditor: true, episodeCommunity: true })
      .then((prefs) => {
        const episode = new URL(sender.url).pathname.startsWith('/bangumi/play/');
        if (!prefs.enabled || !prefs.skipSponsors || (episode && !prefs.episodeCommunity))
          return submit ? 'disabled' : [];
        if (submit) return prefs.segmentEditor ? blSegments.submit(msg) : 'disabled';
        return blSegments(msg.bvid, msg.cid);
      })
      .then(respond, () => respond(null));
    return true;
  }
  if (msg.type === 'deviceFeed' && home && ['android', 'iphone', 'android_hd', 'ipad'].includes(msg.device)) {
    deviceFeed(
      sender.tab.id,
      msg.device,
      msg.refresh === true,
      Number.isSafeInteger(msg.cursor) && msg.cursor > 0 ? msg.cursor : 0
    ).then(respond, () => respond(null));
  } else if (
    msg.type === 'rememberUpReply' &&
    sender.frameId === 0 &&
    /^https:\/\/www\.bilibili\.com\/video\//.test(sender.url) &&
    /^\d{1,20}$/.test(msg.uid) &&
    /^属地 [\p{L}\u00b7 .()（）-]{1,32}$/u.test(msg.text) &&
    Number.isSafeInteger(msg.timestamp) &&
    msg.timestamp > 0 &&
    msg.timestamp <= Date.now() / 1000 + 60
  ) {
    pending = pending
      .then(async () => {
        const prefs = await chrome.storage.local.get({ regions: true, enabled: true });
        if (!prefs.regions || !prefs.enabled) return;
        const rows = recent((await chrome.storage.session.get(upCacheKey))[upCacheKey]);
        if (
          rows.some(
            (r) =>
              r.uid === msg.uid &&
              (r.timestamp > msg.timestamp || (r.timestamp === msg.timestamp && r.text === msg.text))
          )
        )
          return;
        const row = { uid: msg.uid, text: msg.text, timestamp: msg.timestamp, expires: Date.now() + 1800000 };
        await chrome.storage.session.set({
          [upCacheKey]: [row, ...rows.filter((r) => r.uid !== msg.uid)].slice(0, 12)
        });
      })
      .catch(() => {});
    pending.then(() => respond(true));
  } else if (
    msg.type === 'upReply' &&
    sender.frameId === 0 &&
    sender.origin === 'https://space.bilibili.com' &&
    new URL(sender.url).pathname.split('/')[1] === msg.uid
  ) {
    pending
      .then(() => chrome.storage.session.get(upCacheKey))
      .then(
        (data) => {
          respond(recent(data[upCacheKey]).find((r) => r.uid === msg.uid)?.text || '');
        },
        () => respond('')
      );
  } else if (
    msg.type === 'videoImages' &&
    sender.frameId === 0 &&
    sender.tab?.id > 0 &&
    (/^https:\/\/www\.bilibili\.com\/(video|list|bangumi\/play)\//.test(sender.url) ||
      ['https://space.bilibili.com', 'https://t.bilibili.com'].includes(sender.origin))
  ) {
    const id = sender.tab.id;
    const addRules =
      msg.enabled && !msg.avatars
        ? [
            {
              id,
              action: { type: 'redirect', redirect: { extensionPath: '/assets/placeholders/blank.png' } },
              condition: {
                tabIds: [id],
                initiatorDomains: [new URL(sender.url).hostname],
                resourceTypes: ['image'],
                regexFilter:
                  '^https://i[012][.]hdslb[.]com/bfs/face/[^?]+@(48w_48h_1s|74w_74h_1c_1s|96w_96h_1c_1s[.]avif)([.](avif|webp|jpg|png))?([?]|$)'
              }
            }
          ]
        : [];
    dnr.updateSessionRules({ removeRuleIds: [id], addRules }).then(
      () => respond(true),
      () => respond(false)
    );
  } else if (msg.type === 'theme' && sender.tab && sender.frameId === 0 && blThemes.includes(msg.theme)) {
    pending = pending
      .then(() => chrome.storage.local.set({ theme: msg.theme }))
      .then(
        () => respond(true),
        () => respond(false)
      );
  } else if (
    msg.type === 'spaceSearch' &&
    sender.frameId === 0 &&
    sender.origin === 'https://space.bilibili.com' &&
    typeof msg.name === 'string' &&
    msg.name.length > 0 &&
    msg.name.length <= 80
  ) {
    const url = 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(msg.name);
    fetch(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(9000) })
      .then((r) => (r.ok ? r.text() : ''))
      .then(
        (html) => respond(html.length < 3000000 ? html : ''),
        () => respond('')
      );
  } else if (msg.type === 'defer' && sender.tab && sender.frameId === 0) {
    const target = new URL(msg.url);
    if (
      target.origin !== 'https://www.bilibili.com' ||
      target.username ||
      target.password ||
      !/^\/video\/(BV\w+|av\d+)\/?$/.test(target.pathname)
    )
      return false;
    const hash = new URLSearchParams({
      url: blCleanVideoURL(target.href),
      title: String(msg.title || '').slice(0, 100)
    });
    chrome.tabs
      .create({
        url: chrome.runtime.getURL('ui/wait/wait.html#') + hash,
        active: false,
        openerTabId: sender.tab.id,
        windowId: sender.tab.windowId
      })
      .then(
        () => respond(true),
        () => respond(false)
      );
  } else return false;
  return true;
});

// Image rules stay local to a video tab. Drop them on navigation away or close.
chrome.tabs.onRemoved.addListener((id) => {
  feedRequests.get(id)?.abort();
  if (id > 0) dnr.updateSessionRules({ removeRuleIds: [id] }).catch(() => {});
});
chrome.tabs.onUpdated.addListener((id, change) => {
  if (
    id > 0 &&
    change.url?.startsWith('https://www.bilibili.com/') &&
    !/^https:\/\/www\.bilibili\.com\/(video|list|bangumi\/play)\//.test(change.url)
  ) {
    dnr.updateSessionRules({ removeRuleIds: [id] }).catch(() => {});
  }
});
