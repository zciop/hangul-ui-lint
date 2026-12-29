// hangul/tabular-nums — numeric tables / stat blocks should align digits with tabular-nums.
// Static heuristic: a <table> or an element whose class looks like stats/prices/metrics
// containing 3+ numbers, in a project where tabular-nums is set nowhere.
import { stripTags } from '../text-utils.mjs';

const STAT_CLASS_RE = /(^|[\s_-])(stats?|metric|kpi|price|amount|count|number|numeric|table|balance|total|score)([\s_-]|$)/i;
const NUM_RE = /\d[\d,]*(?:\.\d+)?/g;

export default {
  id: 'hangul/tabular-nums',
  defaultSeverity: 'warn',
  description: '숫자 표·통계 블록에는 font-variant-numeric: tabular-nums 로 자릿수를 정렬합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangultabular-nums',
  run(ctx) {
    const { project, options } = ctx;
    const minNumbers = options.minNumbers ?? 3;
    const out = [];

    const projectHasTabular = project.cssRules.some((r) =>
      r.decls.some((d) =>
        ((d.prop === 'font-variant-numeric' || d.prop === 'font-feature-settings') && /tabular-nums/i.test(d.value)),
      ),
    );

    for (const doc of project.markupDocs) {
      const file = project.files.find((f) => f.rel === doc.file);
      if (!file) continue;
      const seenRanges = [];
      for (const el of doc.elements) {
        const cls = el.attrs.class || el.attrs.className || '';
        const isTable = el.tag === 'table';
        const isStat = STAT_CLASS_RE.test(cls);
        if (!isTable && !isStat) continue;
        if (el.selfClosing) continue;
        // skip elements nested inside an already-reported range
        if (seenRanges.some(([s, e]) => el.offset >= s && el.offset < e)) continue;
        const inner = file.content.slice(el.childrenStart, el.endOffset ?? file.content.length);
        const text = stripTags(inner);
        const nums = text.match(NUM_RE) || [];
        if (nums.length < minNumbers) continue;
        seenRanges.push([el.offset, el.endOffset ?? file.content.length]);
        const hasClassTabular = /(^|\s)(tabular-nums|tnum)(\s|$)/.test(cls) || /tabular-nums/.test(el.attrs.style || '');
        if (hasClassTabular || projectHasTabular) continue;
        out.push({
          file: doc.file,
          line: el.line,
          column: el.column + 1,
          message: `숫자 ${nums.length}개가 나열된 <${el.tag}${cls ? '.' + cls.trim().split(/\s+/).join('.') : ''}> 에 tabular-nums 가 없습니다 — 자릿수 폭이 흔들립니다`,
          snippet: `<${el.tag}${cls ? ` class="${cls}"` : ''}> ${nums.slice(0, 4).join(' · ')}`,
          suggestion: 'font-variant-numeric: tabular-nums;',
        });
      }
    }
    return out;
  },
};
