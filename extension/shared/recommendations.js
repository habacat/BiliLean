// Local rules for recommendations only. Missing metadata never counts as zero.
const blRecommendations = (() => {
  'use strict';
  function seconds(value) {
    const match = /^(?:(\d{1,4}):)?(\d{1,5}):([0-5]?\d)$/.exec(String(value ?? '').trim());
    if (!match || (match[1] && +match[2] >= 60)) return;
    return (+match[1] || 0) * 3600 + +match[2] * 60 + +match[3] || undefined;
  }
  function views(value) {
    if (Number.isSafeInteger(value) && value >= 0) return value;
    const match = /^(\d+(?:\.\d+)?|\d{1,3}(?:,\d{3})+)(万|亿)?(?:次播放|播放|观看)?$/.exec(
      String(value ?? '').trim()
    );
    if (!match) return;
    const n = Number(match[1].replaceAll(',', '')) * ({ 万: 1e4, 亿: 1e8 }[match[2]] || 1);
    if (Number.isFinite(n)) return Math.round(n);
  }
  function uid(space) {
    return /^https:\/\/space\.bilibili\.com\/([1-9]\d{0,19})\/?(?:[?#]|$)/.exec(space)?.[1];
  }
  function lines(text) {
    const rows = text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rows.length > 100 || rows.some((s) => s.length > 128))
      throw new Error('每栏最多 100 条，每条不超过 128 个字符');
    return rows;
  }
  const fold = (s) => s.normalize('NFKC').toLowerCase();
  function compile(rules, muted) {
    const ids = new Set(muted.map((item) => item.uid));
    const names = new Set();
    const titles = [...new Set(lines(rules.titles).map(fold))];
    for (const author of lines(rules.authors)) {
      const id = /^(?:uid\s*[:：]?\s*)?([1-9]\d{0,19})$/i.exec(author)?.[1];
      if (id) ids.add(id);
      else names.add(author.replace(/^@/, ''));
    }
    if (!ids.size && !names.size && !titles.length && !rules.minSeconds && !rules.minViews) return null;
    return (row) => {
      if ((ids.size && ids.has(uid(row.space))) || (row.author && names.has(row.author.trim())))
        return 'UP 主';
      if (titles.length) {
        const title = fold(row.title || '');
        if (titles.some((word) => title.includes(word))) return '标题';
      }
      if (rules.keepFollowed && /^(已关注|新关注)$/.test(row.reason)) return;
      if (rules.minSeconds && seconds(row.duration) < rules.minSeconds) return '时长';
      if (rules.minViews && views(row.plays ?? row.views) < rules.minViews) return '播放量';
    };
  }
  // Compile once per change, including storage resets from the popup.
  function watch(prefs, related, update) {
    let { feedRules, mutedCreators } = prefs;
    function apply() {
      let match = null;
      if (!related || feedRules.related) {
        try {
          match = compile(feedRules, mutedCreators);
        } catch {
          // A malformed preference must not break native navigation or hide all results.
        }
      }
      update(match, mutedCreators);
    }
    function changed(changes, area) {
      if (area !== 'local') return;
      if (changes.enabled?.newValue === false) {
        chrome.storage.onChanged.removeListener(changed);
        update(null, []);
        return;
      }
      if (!changes.feedRules && !changes.mutedCreators) return;
      if (changes.feedRules) feedRules = blPreference('feedRules', changes.feedRules.newValue);
      if (changes.mutedCreators)
        mutedCreators = blPreference('mutedCreators', changes.mutedCreators.newValue);
      apply();
    }
    chrome.storage.onChanged.addListener(changed);
    apply();
  }
  return Object.freeze({ uid, seconds, compile, watch });
})();
