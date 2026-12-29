// hangul/line-length — a comfortable Korean line is ~28–40 characters; static approximation via max-width in em/ch.
import { fmt } from './_shared.mjs';

export default {
  id: 'hangul/line-length',
  defaultSeverity: 'warn',
  description: '한 줄에 한글 28~40자 (max-width: 약 38em)를 권장합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangufline-length',
  run(ctx) {
    const { project, options } = ctx;
    const max = options.max ?? 40;
    const min = options.min ?? 28;
    if (!project.hasKorean) return [];
    const out = [];
    for (const rule of project.cssRules) {
      for (const d of rule.decls) {
        if (d.prop !== 'max-width' && d.prop !== 'inline-size') continue;
        const v = d.value.trim().toLowerCase();
        let chars = null;
        const mEm = /^([\d.]+)(em|rem)$/.exec(v);
        const mCh = /^([\d.]+)ch$/.exec(v);
        if (mEm) chars = parseFloat(mEm[1]);
        else if (mCh) chars = parseFloat(mCh[1]) * 0.5; // 1ch ≈ 0.5 Korean em
        if (chars === null) continue;
        if (chars > max) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `한 줄 길이 약 ${fmt(chars, 0)}자 (max-width: ${d.value}) — 한글 ${min}~${max}자 권장 (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { ${d.prop}: ${d.value} }`.trim(),
            suggestion: `max-width: ${Math.round((min + max) / 2)}em; /* ≈ 38자 */`,
          });
        }
      }
    }
    return out;
  },
};
