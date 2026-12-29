// hangul/josa-mismatch — 은/는, 이/가, 을/를, 과/와, 으로/로, 이에요/예요 chosen by the
// final consonant (받침) of the preceding syllable.
import { findJosaMismatches } from '../josa.mjs';

export default {
  id: 'hangul/josa-mismatch',
  defaultSeverity: 'warn',
  description: '앞말의 받침에 따라 은/는·이/가·을/를·과/와·으로/로·이에요/예요 를 판별합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hanguljosa-mismatch',
  run(ctx) {
    const { project, options } = ctx;
    const allow = new Set((options.allow || []).map((s) => String(s)));
    const out = [];
    for (const t of project.texts) {
      if (t.kind !== 'text' && t.kind !== 'md') continue;
      const mismatches = findJosaMismatches(t.text);
      for (const mm of mismatches) {
        const corrected = mm.word + mm.expected;
        if (allow.has(mm.matched) || allow.has(corrected)) continue;
        out.push({
          file: t.file,
          line: t.line,
          column: t.column + mm.index,
          message: `조사 불일치: '${mm.matched}' → '${corrected}' ('${mm.word}' 끝소리: ${mm.reason})`,
          snippet: mm.matched,
          suggestion: corrected,
        });
      }
    }
    return out;
  },
};
