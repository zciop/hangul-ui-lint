// hangul/typographic-quotes — curly quotes “ ” ‘ ’ and a real ellipsis … in Korean copy.
const HANGUL = /[\uAC00-\uD7A3]/;

export default {
  id: 'hangul/typographic-quotes',
  defaultSeverity: 'info',
  description: '한글 인용부호는 “ ” ‘ ’, 말줄임은 … 를 사용합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangultypographic-quotes',
  run(ctx) {
    const { project } = ctx;
    const out = [];
    for (const t of project.texts) {
      if (t.kind !== 'text' && t.kind !== 'md') continue;
      const text = t.text;
      // double quotes around Korean
      const dq = /"([^"\n]{1,40})"/g;
      let m;
      while ((m = dq.exec(text)) !== null) {
        const before = text[m.index - 1] || '';
        const after = text[m.index + m[0].length] || '';
        if (!HANGUL.test(m[1]) && !HANGUL.test(before) && !HANGUL.test(after)) continue;
        out.push({
          file: t.file, line: t.line, column: t.column + m.index,
          message: `직선 따옴표: "${m[1]}" → “${m[1]}”`,
          snippet: m[0],
          suggestion: `“${m[1]}”`,
        });
      }
      // single quotes around Korean
      const sq = /'([^'\n]{1,30})'/g;
      while ((m = sq.exec(text)) !== null) {
        if (!HANGUL.test(m[1])) continue;
        out.push({
          file: t.file, line: t.line, column: t.column + m.index,
          message: `직선 따옴표: '${m[1]}' → ‘${m[1]}’`,
          snippet: m[0],
          suggestion: `‘${m[1]}’`,
        });
      }
      // three dots → …
      const dots = /\.\.\./g;
      while ((m = dots.exec(text)) !== null) {
        const before = text[m.index - 1] || '';
        const after = text[m.index + 3] || '';
        if (!HANGUL.test(before) && !HANGUL.test(after)) continue;
        out.push({
          file: t.file, line: t.line, column: t.column + m.index,
          message: `말줄임표 ... → … (한 글자)`,
          snippet: text.slice(Math.max(0, m.index - 6), m.index + 9),
          suggestion: '…',
        });
      }
    }
    return out;
  },
};
