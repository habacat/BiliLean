// Community protocol keys are also the stable storage keys. A full-video
// label is never a time range. Mute suggestions and points are visual only.
const blSegmentConfig = (() => {
  const types = {
    sponsor: ['口播广告', '#35d66c', '付费推广或直接广告'],
    intro: ['片头与过场', '#29d9ef', '不含正片内容的开场动画或过场'],
    outro: ['片尾与鸣谢', '#648aff', '结束画面或致谢，保留彩蛋'],
    selfpromo: ['自我推广', '#f6d64a', '自家产品、无偿推广或赞助邀请'],
    interaction: ['三连提醒', '#ea77ed', '简短的点赞、投币或关注提醒'],
    preview: ['回顾与预告', '#419be6', '正片中重复出现的内容集锦'],
    padding: ['无关填充', '#b6beca', '搬运视频首尾的黑屏或无关画面'],
    filler: ['离题闲聊', '#ac83ff', '不影响理解正片的闲聊或玩笑'],
    music_offtopic: ['非音乐部分', '#ff983d', '仅限音乐视频中的非音乐内容'],
    poi_highlight: ['精彩时刻', '#ff548c', '观众关注的单个时间点'],
    jumpscare: ['惊吓提醒', '#ff625c', '社区标出的突发惊吓或大音量片段']
  };
  const modes = {
    once: '自动跳过一次',
    always: '每次自动跳过',
    manual: '提示手动跳过',
    mark: '只显示标记',
    off: '关闭'
  };
  function supports(key, action) {
    if (typeof key !== 'string' || !Object.hasOwn(types, key)) return false;
    if (key === 'poi_highlight') return action === 'poi';
    if (key === 'jumpscare') return action === 'mute';
    return action === 'skip' || (action === 'mute' && !['padding', 'music_offtopic'].includes(key));
  }
  function rules(value) {
    const result = {};
    for (const [key, [, color]] of Object.entries(types)) {
      const item = value?.[key];
      const mode = item?.mode;
      const valid =
        typeof mode === 'string' &&
        Object.hasOwn(modes, mode) &&
        (supports(key, 'skip') || mode === 'mark' || mode === 'off');
      result[key] = {
        mode: valid ? mode : ['sponsor', 'intro', 'outro'].includes(key) ? 'once' : 'mark',
        color: typeof item?.color === 'string' && /^#[\da-f]{6}$/i.test(item.color) ? item.color : color
      };
    }
    return result;
  }
  function draftError({ category, start, end, duration }) {
    if (!supports(category, 'skip')) return '请选择可跳过的片段类型';
    if (![start, end, duration].every(Number.isFinite)) return '请填写起点和终点，可输入分秒或秒数';
    if (start < 0 || end > duration || duration <= 0) return '时间超出视频范围';
    if (start >= end) return '终点要晚于起点';
    if (category === 'sponsor' && end - start < 1) return '口播广告至少需要 1 秒';
    if (end - start < 0.5) return '片段至少需要 0.5 秒';
    if (end - start >= duration * 0.9 || (category !== 'padding' && end - start > duration * 0.8))
      return '片段过长，请只标出需要跳过的部分';
    return '';
  }
  function time(seconds, precise = false) {
    const ms = Math.round(seconds * 1000);
    const s = Math.floor(ms / 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const hours = s >= 3600 ? Math.floor(s / 3600) + ':' : '';
    return (
      hours +
      pad(Math.floor(s / 60) % 60) +
      ':' +
      pad(s % 60) +
      (precise ? '.' + String(ms % 1000).padStart(3, '0') : '')
    );
  }
  return { types, modes, supports, rules, draftError, time };
})();
