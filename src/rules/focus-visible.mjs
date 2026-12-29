// kwcag/focus-visible — KWCAG 2.2 6.1.2 (초점 이동과 표시): removing outline without a
// visible :focus-visible replacement is an error.
import { isInteractiveSelector, selectorParts } from './_shared.mjs';

function removesOutline(d) {
  const v = d.value.trim().toLowerCase();
  if (d.prop === 'outline') return /^(none|0(px|em|rem|pt)?|hidden|transparent)\b/.test(v);
  if (d.prop === 'outline-style') return /^(none|hidden)\b/.test(v);
  if (d.prop === 'outline-width') return /^0(px|em|rem|pt)?$/.test(v);
  return false;
}

function hasVisibleOutlineDecl(d) {
  if (d.prop === 'outline') {
    const v = d.value.trim().toLowerCase();
    if (/^(none|0(px|em|rem)?|hidden)\b/.test(v)) return false;
    return /(\d|thin|medium|thick|solid|auto|dashed|dotted|double)/.test(v);
  }
  if (d.prop === 'outline-style') return !/^(none|hidden)$/.test(d.value.trim().toLowerCase());
  if (d.prop === 'outline-width') return !/^0(px|em|rem)?$/.test(d.value.trim().toLowerCase());
  return false;
}

function hasVisibleBoxShadow(d) {
  if (d.prop !== 'box-shadow') return false;
  const v = d.value.trim().toLowerCase();
  if (/^none\b/.test(v)) return false;
  if (/^0(px|em|rem)?\s*$/.test(v)) return false;
  if (/^(inherit|initial|unset|var\()/.test(v)) return false;
  return true;
}

export default {
  id: 'kwcag/focus-visible',
  defaultSeverity: 'error',
  description: 'outline: none 단독 금지 — :focus-visible에 가시적 초점 스타일을 둡니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#kwcagfocus-visible',
  run(ctx) {
    const { project } = ctx;
    const out = [];

    // Does the project provide any visible :focus-visible style (outline or box-shadow)?
    const hasVisibleFocusVisible = project.cssRules.some((r) =>
      selectorParts(r.selector).some((s) => s.includes(':focus-visible')) &&
      r.decls.some((d) => (hasVisibleOutlineDecl(d) || hasVisibleBoxShadow(d))),
    );

    for (const rule of project.cssRules) {
      const removals = rule.decls.filter(removesOutline);
      if (!removals.length) continue;
      const parts = selectorParts(rule.selector);
      const isFocusVisibleSel = parts.some((s) => s.includes(':focus-visible'));
      const ruleHasReplacement = rule.decls.some((d) => hasVisibleBoxShadow(d)) || rule.decls.some((d) => hasVisibleOutlineDecl(d) && d.prop.startsWith('outline'));
      for (const d of removals) {
        if (isFocusVisibleSel) {
          if (ruleHasReplacement) continue;
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `:focus-visible 에서 outline 을 지우고 대체 스타일(box-shadow 등)이 없습니다 (${rule.selector})`,
            snippet: `${rule.selector} { ${d.prop}: ${d.value} }`,
            suggestion: ':focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }',
          });
          continue;
        }
        const isFocusLike = parts.some((s) => s.includes(':focus')) || isInteractiveSelector(rule.selector) || /^\s*\*/.test(rule.selector) || rule.origin === 'inline';
        if (!isFocusLike) continue;
        if (hasVisibleFocusVisible) continue; // valid pattern: *:focus{outline:none} + :focus-visible{outline:2px}
        out.push({
          file: rule.file, line: d.line, column: d.column,
          message: `포커스 표시(outline)를 지웠지만 프로젝트에 가시적 :focus-visible 스타일이 없습니다 (${rule.selector || 'inline'})`,
          snippet: `${rule.selector} { ${d.prop}: ${d.value} }`,
          suggestion: ':focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }',
        });
      }
    }
    return out;
  },
};
