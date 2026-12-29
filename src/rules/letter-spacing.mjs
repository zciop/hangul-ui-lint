// hangul/letter-spacing — Latin-style positive tracking scatters Hangul syllables.
import { findDecl, fmt } from './_shared.mjs';

export default {
  id: 'hangul/letter-spacing',
  defaultSeverity: 'warn',
  description: '한글 본문 자간은 -0.01em ~ 0.03em 범위를 권장합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangufletter-spacing',
  run(ctx) {
    const { project, options } = ctx;
    const maxEm = options.maxEm ?? 0.03;
    const minEm = options.minEm ?? -0.02;
    if (!project.hasKorean) return [];
    const out = [];
    for (const rule of project.cssRules) {
      for (const d of rule.decls) {
        if (d.prop !== 'letter-spacing') continue;
        const v = d.value.trim().toLowerCase();
        if (v === 'normal' || v === 'inherit' || v === 'initial' || v.startsWith('var(')) continue;
        let em = null;
        const mEm = /^(-?[\d.]+)em$/.exec(v);
        const mPx = /^(-?[\d.]+)px$/.exec(v);
        if (mEm) em = parseFloat(mEm[1]);
        else if (mPx) {
          const fsDecl = findDecl(rule, 'font-size');
          const fsPxMatch = fsDecl && /^([\d.]+)px$/i.exec(fsDecl.value.trim());
          const fs = fsPxMatch ? parseFloat(fsPxMatch[1]) : 16;
          em = parseFloat(mPx[1]) / fs;
        } else continue;
        if (em > maxEm) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `자간 ${fmt(em, 3)}em — 한글 음절이 흩어집니다 (권장 −0.01em~${maxEm}em) (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { letter-spacing: ${d.value} }`.trim(),
            suggestion: 'letter-spacing: 0; (또는 -0.01em)',
          });
        } else if (em < minEm) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `자간 ${fmt(em, 3)}em — 너무 좁아 획이 겹칠 수 있습니다 (권장 −0.01em~${maxEm}em) (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { letter-spacing: ${d.value} }`.trim(),
            suggestion: 'letter-spacing: -0.01em;',
          });
        }
      }
    }
    return out;
  },
};
