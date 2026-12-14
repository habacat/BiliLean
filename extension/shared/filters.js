// One substring or /expression/iu per line. Never evaluate flags that change
// lastIndex across comments. Reject malformed or obviously explosive patterns.
function blFilters(text) {
  const rules = [];
  for (const [index, line] of String(text || '')
    .split(/\r?\n/)
    .entries()) {
    const s = line.trim();
    if (!s) continue;
    if (rules.length >= 100 || s.length > 256) throw new Error('最多 100 条规则，每条不超过 256 个字符');
    const part = s.match(/^\/(.+)\/([a-z]*)$/i);
    if (!part) {
      rules.push((m) => m.includes(s));
      continue;
    }
    try {
      if (!/^[imsu]*$/.test(part[2]) || /\([^)]*[+*{|][^)]*\)[+*{]/.test(part[1])) throw new Error();
      const re = new RegExp(part[1], part[2]);
      rules.push((m) => re.test(m));
    } catch {
      throw new Error('第 ' + (index + 1) + ' 行正则无效或含复杂重复，请修改');
    }
  }
  return (message) => rules.some((test) => test(message));
}
