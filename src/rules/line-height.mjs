// hangul/line-height — unitless line-height ratio for Korean body text (1.5–1.9) and headings (≥1.25).
import { findDecl, fmt, isHeadingLike } from './_shared.mjs';

function ratioFromDecl(rule, d) {
  const v = d.value.trim().toLowerCase();
  if (v === 'normal' || v === 'inherit' || v === 'initial' || v === 'unset' || v.startsWith('var(')) return null;
  let ratio = null;
  if (/^[\d.]+$/.test(v) || /^[\d.]+(em)$/.test(v)) {
    ratio = parseFloat(v);
  } else if (/^[\d.]+%$/.test(v)) {
    ratio = parseFloat(v) / 100;
  } else if (/^[\d.]+px$/.test(v)) {
    const fs = findDecl(rule, 'font-size');
    if (!fs) return null;
    const fsPx = /^([\d.]+)px$/i.exec(fs.value.trim());
    if (!fsPx) return null;
    ratio = parseFloat(v) / parseFloat(fsPx[1]);
  } else {
    return null;
  }
  return Number.isFinite(ratio) ? ratio : null;
}

export default {
  id: 'hangul/line-height',
  defaultSeverity: 'warn',
  description: '본문 줄 높이 1.5~1.9, 제목 1.25 이상(단위 없는 배수)을 권장합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangufline-height',
  run(ctx) {
    const { project, options } = ctx;
    const minBody = options.minBody ?? 1.5;
    const minHeading = options.minHeading ?? 1.25;
    const maxBody = options.maxBody ?? 1.9;
    if (!project.hasKorean) return [];
    const out = [];
    for (const rule of project.cssRules) {
      for (const d of rule.decls) {
        if (d.prop !== 'line-height') continue;
        const ratio = ratioFromDecl(rule, d);
        if (ratio === null) continue;
        const r = fmt(ratio, 2);
        const heading = isHeadingLike(rule);
        if (heading) {
          if (ratio < minHeading) {
            out.push({
              file: rule.file, line: d.line, column: d.column,
              message: `제목 줄 높이 ${r} — 너무 좁습니다 (제목 ${minHeading}+) (${rule.selector || 'inline'})`,
              snippet: `${rule.selector} { line-height: ${d.value} }`.trim(),
              suggestion: 'line-height: 1.3;',
            });
          }
          continue;
        }
        if (ratio < minHeading) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `줄 높이 ${r} — 너무 좁습니다 (제목 ${minHeading}+ · 본문 ${minBody}~${maxBody}) (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { line-height: ${d.value} }`.trim(),
            suggestion: 'line-height: 1.6;',
          });
        } else if (ratio < minBody) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `줄 높이 ${r} — 본문 기준 ${minBody}~${maxBody} 에 못 미칩니다 (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { line-height: ${d.value} }`.trim(),
            suggestion: 'line-height: 1.6;',
          });
        } else if (ratio > maxBody + 0.5) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `줄 높이 ${r} — 본문 기준(${minBody}~${maxBody})보다 과하게 넓습니다 (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { line-height: ${d.value} }`.trim(),
            suggestion: 'line-height: 1.6;',
          });
        }
      }
    }
    return out;
  },
};
