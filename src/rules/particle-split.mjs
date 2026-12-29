// hangul/particle-split — Korean particles must not be left outside an inline tag
// (e.g. <b>사장</b>님이 → <b>사장님이</b>).
import { isHangulSyllable } from '../josa.mjs';

const PARTICLE_AFTER_TAG =
  /<\/(b|strong|span|em|i|mark|small|u|a|code|s|q|abbr|time|label)>(에서|으로|까지|부터|보다|처럼|같이|밖에|마다|님(?:이에요|예요|에게|한테|으로|이|은|을|의|과|와|도|만|께|로)?|은|는|이|가|을|를|의|에|로|와|과|도|만|께)(?![가-힣])/g;

const MARKUP_EXTS = new Set(['.html', '.htm', '.jsx', '.tsx', '.vue', '.svelte']);

/** Mask out comments, script and style bodies, code/pre blocks (keeping offsets). */
function maskNonProse(content) {
  let out = content;
  const blank = (m) => m.replace(/[^\n\r]/g, ' ');
  out = out.replace(/<!--[\s\S]*?-->/g, blank);
  out = out.replace(/<script\b[\s\S]*?<\/script\s*>/gi, blank);
  out = out.replace(/<style\b[\s\S]*?<\/style\s*>/gi, blank);
  out = out.replace(/<(pre|code)\b[\s\S]*?<\/\1\s*>/gi, blank);
  return out;
}

export default {
  id: 'hangul/particle-split',
  defaultSeverity: 'error',
  description: '조사·어미가 별도 인라인 태그 밖으로 쪼개지지 않도록 합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangulparticle-split',
  run(ctx) {
    const { project } = ctx;
    const out = [];
    for (const file of project.files) {
      if (!MARKUP_EXTS.has(file.ext)) continue;
      const masked = maskNonProse(file.content);
      PARTICLE_AFTER_TAG.lastIndex = 0;
      let m;
      while ((m = PARTICLE_AFTER_TAG.exec(masked)) !== null) {
        const before = masked[m.index - 1];
        if (!isHangulSyllable(before)) continue;
        const p = file.lineMap.pos(m.index);
        const tag = m[1];
        const particle = m[2];
        out.push({
          file: file.rel,
          line: p.line,
          column: p.column,
          message: `조사 '${particle}'가 </${tag}> 밖으로 쪼개졌습니다 — 조사를 태그 안으로 넣으세요 (<${tag}>…${particle}</${tag}>)`,
          snippet: `…</${tag}>${particle}`,
          suggestion: `조사를 </${tag}> 앞으로: <${tag}>단어${particle}</${tag}>`,
        });
      }
    }
    return out;
  },
};
