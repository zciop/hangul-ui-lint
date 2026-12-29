// hangul/break-all — word-break: break-all (or Tailwind `break-all`) cuts Korean words mid-syllable.
import { isHangulText } from './_shared.mjs';

export default {
  id: 'hangul/break-all',
  defaultSeverity: 'error',
  description: '한글·영문 혼용에 word-break: break-all 금지 — 단어 중간이 잘립니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangulbreak-all',
  run(ctx) {
    const { project } = ctx;
    if (!project.hasKorean) return [];
    const out = [];
    for (const rule of project.cssRules) {
      for (const d of rule.decls) {
        if (d.prop === 'word-break' && /^break-all\b/i.test(d.value)) {
          out.push({
            file: rule.file,
            line: d.line,
            column: d.column,
            message: `한글·영문 혼용에서 단어 중간이 절단됩니다 (word-break: break-all) (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { word-break: ${d.value} }`.trim(),
            suggestion: 'word-break: keep-all; overflow-wrap: anywhere; /* URL·코드에만 */',
          });
        }
      }
    }
    // Tailwind utility class `break-all` (also with variants like md:break-all)
    for (const doc of project.markupDocs) {
      for (const el of doc.elements) {
        const clsAttr = el.attrList.find((a) => a.name === 'class' || a.name === 'classname');
        if (!clsAttr || !clsAttr.value) continue;
        const tokens = clsAttr.value.split(/\s+/).filter(Boolean);
        const hit = tokens.find((t) => /(^|:)break-all$/.test(t));
        if (hit) {
          out.push({
            file: doc.file,
            line: el.line,
            column: el.column + 1,
            message: `Tailwind \`${hit}\` 클래스가 한글 단어 중간 줄바꿈을 허용합니다 (<${el.tag}>)`,
            snippet: `<${el.tag} class="${clsAttr.value}">`,
            suggestion: 'break-keep (word-break: keep-all) + overflow-wrap: anywhere (URL만)',
          });
        }
      }
    }
    return out;
  },
};

export { isHangulText };
