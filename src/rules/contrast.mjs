// kwcag/contrast — real WCAG 2.x relative-luminance contrast calculation.
// KWCAG 2.2 5.4.3 (명도 대비): text 4.5:1, large text (≥24px, or ≥18.66px bold) 3:1.
import {
  parseColor, parseBackgroundShorthand, composite, contrastRatio,
  relativeLuminance, toHex, suggestAccessibleColor,
} from '../color.mjs';
import { findDecl, parseLengthPx, fmt } from './_shared.mjs';

function resolveBackground(rule, project, cache) {
  const bgc = findDecl(rule, 'background-color');
  if (bgc) {
    const c = parseColor(bgc.value);
    if (c) return { color: c, raw: bgc.value };
  }
  const bg = findDecl(rule, 'background');
  if (bg) {
    const c = parseBackgroundShorthand(bg.value);
    if (c) return { color: c, raw: bg.value };
  }
  // fall back to a global html/body/:root background if the project declares one
  if (!cache.defaultBg) {
    cache.defaultBg = null;
    for (const r of project.cssRules) {
      if (!/^(html|body|:root)\b/i.test(r.selector.trim())) continue;
      const d = findDecl(r, 'background-color') || findDecl(r, 'background');
      if (!d) continue;
      const c = d.prop === 'background' ? parseBackgroundShorthand(d.value) : parseColor(d.value);
      if (c) { cache.defaultBg = { color: c, raw: d.value }; break; }
    }
  }
  return cache.defaultBg || null;
}

function weightOf(rule) {
  const d = findDecl(rule, 'font-weight');
  if (!d) return 400;
  const v = d.value.trim().toLowerCase();
  if (v === 'bold' || v === 'bolder') return 700;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? 400 : n;
}

export default {
  id: 'kwcag/contrast',
  defaultSeverity: 'error',
  description: 'KWCAG 2.2 5.4.3 명도 대비: 텍스트 4.5:1, 큰 텍스트(18pt↑ 또는 14pt 굵게↑) 3:1.',
  docs: 'https://github.com/zciop/hangul-ui-lint#kwcagcontrast',
  run(ctx) {
    const { project, options } = ctx;
    const normalThreshold = options.normal ?? 4.5;
    const largeThreshold = options.large ?? 3;
    const out = [];
    const cache = {};

    for (const rule of project.cssRules) {
      const colorDecl = findDecl(rule, 'color');
      if (!colorDecl) continue;
      if (/^(inherit|initial|unset|currentcolor|revert|var\()/i.test(colorDecl.value.trim())) continue;
      if (/::(selection|placeholder|marker)/.test(rule.selector)) continue;
      const fgRaw = parseColor(colorDecl.value);
      if (!fgRaw) continue;
      const bgInfo = resolveBackground(rule, project, cache);
      if (!bgInfo) continue;
      let bg = bgInfo.color;
      if ((bg.a ?? 1) < 1) bg = composite(bg, { r: 255, g: 255, b: 255, a: 1 });
      const fg = (fgRaw.a ?? 1) < 1 ? composite(fgRaw, bg) : fgRaw;

      const fsDecl = findDecl(rule, 'font-size');
      const fs = fsDecl ? parseLengthPx(fsDecl.value, { emPx: 16 }) : null;
      const weight = weightOf(rule);
      const isLarge = fs !== null && (fs >= 24 || (fs >= 18.66 && weight >= 700));
      const threshold = isLarge ? largeThreshold : normalThreshold;

      const ratio = contrastRatio(fg, bg);
      if (ratio + 1e-9 >= threshold) continue;

      const ratioStr = fmt(ratio, 2);
      const hexFg = toHex(fg);
      const hexBg = toHex(bg);
      const fix = suggestAccessibleColor(fg, bg, threshold);
      out.push({
        file: rule.file,
        line: colorDecl.line,
        column: colorDecl.column,
        message: `명도 대비 ${ratioStr}:1 (${hexFg} on ${hexBg}) — ${threshold}:1 필요${isLarge ? ' (큰 텍스트)' : ''} (${rule.selector || 'inline'})`,
        snippet: `${rule.selector} { color: ${colorDecl.value}; background: ${bgInfo.raw} }`.trim(),
        suggestion: fix
          ? `color: ${fix.hex} (${fmt(fix.ratio, 2)}:1) — 명도만 조정한 제안`
          : '전경/배경 색을 바꿔 4.5:1 이상 확보',
        data: { ratio, threshold, foreground: hexFg, background: hexBg },
      });
    }
    return out;
  },
};

export { relativeLuminance };
