// kwcag/target-size — touch targets should be ≥44×44 CSS px (KWCAG 2.2 6.1.3, WCAG 2.5.5 AAA).
import { isInteractiveSelector, parseLengthPx, selectorParts } from './_shared.mjs';

function pxOf(rule, prop) {
  let val = null;
  for (const d of rule.decls) {
    if (d.prop !== prop) continue;
    if (/%|vw|vh|auto|calc|var\(|fit-content|max-content|min-content/i.test(d.value)) { val = null; continue; }
    val = parseLengthPx(d.value, { emPx: 16 });
  }
  return val;
}

export default {
  id: 'kwcag/target-size',
  defaultSeverity: 'warn',
  description: '터치 타깃은 44×44 CSS px 이상 (인라인 텍스트 링크 제외).',
  docs: 'https://github.com/zciop/hangul-ui-lint#kwcagtarget-size',
  run(ctx) {
    const { project, options } = ctx;
    const min = options.size ?? 44;
    const out = [];
    for (const rule of project.cssRules) {
      const parts = selectorParts(rule.selector);
      if (!parts.some((p) => isInteractiveSelector(p))) continue;
      const w = pxOf(rule, 'width') ?? pxOf(rule, 'min-width');
      const h = pxOf(rule, 'height') ?? pxOf(rule, 'min-height');
      const wDecl = rule.decls.find((d) => ['width', 'min-width'].includes(d.prop) && pxOf(rule, d.prop) !== null);
      const hDecl = rule.decls.find((d) => ['height', 'min-height'].includes(d.prop) && pxOf(rule, d.prop) !== null);
      if (w === null && h === null) continue;
      const smallW = w !== null && w < min;
      const smallH = h !== null && h < min;
      if (!smallW && !smallH) continue;
      const decl = smallW ? wDecl : hDecl;
      const sizeStr = `${w !== null ? w : '?'}×${h !== null ? h : '?'}px`;
      out.push({
        file: rule.file, line: decl.line, column: decl.column,
        message: `터치 타깃 ${sizeStr} — ${min}×${min}px 이상 권장 (${rule.selector || 'inline'})`,
        snippet: `${rule.selector} { ${decl.prop}: ${decl.value} }`.trim(),
        suggestion: `최소 ${min}×${min}px (또는 ::before 로 히트 영역 확장)`,
      });
    }
    return out;
  },
};
