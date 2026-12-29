// hangul/keep-all — long Korean text blocks should use word-break: keep-all.
import { countHangulLocal, findDecl } from './_shared.mjs';
import { snippet } from '../text-utils.mjs';

export default {
  id: 'hangul/keep-all',
  defaultSeverity: 'error',
  description: '긴 한글 문단은 word-break: keep-all 로 단어 중간 줄바꿈을 막습니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangulkeep-all',
  run(ctx) {
    const { project, options } = ctx;
    const minChars = options.minChars ?? 20;
    if (!project.hasKorean) return [];

    const out = [];
    let anyWordBreak = false;

    for (const rule of project.cssRules) {
      for (const d of rule.decls) {
        if (d.prop !== 'word-break') continue;
        anyWordBreak = true;
        if (/^normal\b/i.test(d.value)) {
          out.push({
            file: rule.file,
            line: d.line,
            column: d.column,
            message: `한글 줄바꿈이 단어 중간에서 끊깁니다 (word-break: normal) — keep-all 권장 (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { word-break: ${d.value} }`.trim(),
            suggestion: 'word-break: keep-all; overflow-wrap: break-word;',
          });
        }
      }
    }

    // Heuristic: the project has long Korean text but no word-break declaration anywhere.
    if (!anyWordBreak) {
      const seenFiles = new Set();
      for (const t of project.texts) {
        if (t.kind !== 'text' && t.kind !== 'md') continue;
        if (countHangulLocal(t.text) < minChars) continue;
        if (seenFiles.has(t.file)) continue;
        seenFiles.add(t.file);
        out.push({
          file: t.file,
          line: t.line,
          column: t.column,
          message: `긴 한글 문단(${countHangulLocal(t.text)}자)이 있지만 프로젝트에 word-break: keep-all 설정이 없습니다`,
          snippet: snippet(t.text),
          suggestion: 'word-break: keep-all; overflow-wrap: break-word;',
        });
      }
    }
    return out;
  },
};

export { findDecl };
