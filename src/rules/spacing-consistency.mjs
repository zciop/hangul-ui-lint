// hangul/spacing-consistency — mixing "3개" and "3 개" on one screen smells like machine translation.
// Korean orthography (한글 맞춤법 제43항) writes a number + counter unit without a space.
const UNIT_RE = /(\d[\d,]*)(\s?)(개월|시간|분|초|일|주|년|회|번|층|잔|권|장|쪽|개|명|건|원)/g;

export default {
  id: 'hangul/spacing-consistency',
  defaultSeverity: 'info',
  description: '숫자+단위 표기(3개 vs 3 개)를 한 화면에서 하나로 통일합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangulspacing-consistency',
  run(ctx) {
    const { project } = ctx;
    const attached = [];
    const spaced = [];
    for (const t of project.texts) {
      if (t.kind !== 'text' && t.kind !== 'md') continue;
      UNIT_RE.lastIndex = 0;
      let m;
      while ((m = UNIT_RE.exec(t.text)) !== null) {
        // skip numbers embedded in longer tokens like "2026-12-30" (handled by unit list) or version strings "v1.0.0"
        const before = t.text[m.index - 1] || '';
        if (/[0-9.,a-zA-Z-]/.test(before)) continue;
        const rec = {
          file: t.file,
          line: t.line,
          column: t.column + m.index,
          full: m[0],
          digit: m[1],
          unit: m[3],
          space: m[2],
        };
        if (m[2] === '') attached.push(rec); else spaced.push(rec);
      }
    }
    const out = [];
    if (spaced.length > 0) {
      const mixed = attached.length > 0;
      const first = spaced[0];
      out.push({
        file: first.file,
        line: first.line,
        column: first.column,
        message: mixed
          ? `숫자+단위 표기 혼재: 붙여쓰기('${attached[0].full}') ${attached.length}회 vs 띄어쓰기('${first.full}') ${spaced.length}회 — 붙여쓰기로 통일하세요`
          : `숫자+단위는 붙여 씁니다: '${first.full}' → '${first.digit}${first.unit}'`,
        snippet: first.full,
        suggestion: `${first.digit}${first.unit}`,
      });
    }
    return out;
  },
};
