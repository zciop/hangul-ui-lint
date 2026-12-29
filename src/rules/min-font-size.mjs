// hangul/min-font-size — Korean strokes blur below 12px; body copy should be ≥14px (≥16px on mobile).
import { findDecl, isCaptionLike } from './_shared.mjs';

function fontSizePx(rule) {
  const d = findDecl(rule, 'font-size');
  if (!d) return null;
  const m = /^([\d.]+)(px|rem)$/i.exec(d.value.trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2].toLowerCase() === 'rem' ? n * 16 : n;
}

export default {
  id: 'hangul/min-font-size',
  defaultSeverity: 'warn',
  description: '본문 ≥14px(모바일 ≥16px), 캡션 ≥12px, 12px 미만은 error.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangulmin-font-size',
  run(ctx) {
    const { project, options } = ctx;
    const body = options.body ?? 14;
    const caption = options.caption ?? 12;
    const mobile = options.mobile ?? 16;
    if (!project.hasKorean) return [];
    const out = [];
    for (const rule of project.cssRules) {
      const fs = fontSizePx(rule);
      if (fs === null) continue;
      const decl = findDecl(rule, 'font-size');
      const label = rule.selector || 'inline';
      if (fs < caption) {
        out.push({
          file: rule.file, line: decl.line, column: decl.column,
          severity: 'error',
          message: `font-size ${fs}px — ${caption}px 미만 한글은 획이 뭉칩니다 (${label})`,
          snippet: `${rule.selector} { font-size: ${decl.value} }`.trim(),
          suggestion: 'font-size: 16px; /* 캡션도 12px 이상 */',
        });
      } else if (fs < body && !isCaptionLike(rule)) {
        out.push({
          file: rule.file, line: decl.line, column: decl.column,
          message: `font-size ${fs}px — 본문 기준 ${body}px(모바일 ${mobile}px) 이상 권장 (${label})`,
          snippet: `${rule.selector} { font-size: ${decl.value} }`.trim(),
          suggestion: 'font-size: 16px;',
        });
      }
    }
    return out;
  },
};
