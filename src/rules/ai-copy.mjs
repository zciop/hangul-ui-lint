// hangul/ai-copy — rule-based dictionary of AI-translationese / mechanical Korean UI copy,
// 합쇼체·해요체 tone mixing, and overly long button labels. No LLM involved.
const DICTIONARY = [
  { re: /클릭하십시오/g, label: '명령조 번역투', suggestion: '누르기' },
  { re: /클릭하세요/g, label: '번역투 CTA', suggestion: '누르기' },
  { re: /눌러주세요/g, label: '기계적 CTA', suggestion: '눌러 주세요' },
  { re: /시작해보세요/g, label: '기계적 CTA', suggestion: '시작하기' },
  { re: /확인해보세요/g, label: '기계적 CTA', suggestion: '확인하기' },
  { re: /더\s*알아보기/g, label: '번역투 CTA', suggestion: '자세히 보기' },
  { re: /액세스하기|액세스/g, label: '영어 번역투', suggestion: '열기' },
  { re: /당신의/g, label: '번역투 대명사', suggestion: '내' },
  { re: /이용자/g, label: '번역투 어휘', suggestion: '고객' },
  { re: /하시기\s*바랍니다/g, label: '명령조 번역투', suggestion: '해 주세요' },
  { re: /제출하세요/g, label: '명령조 CTA', suggestion: '보내기' },
  { re: /로그인하세요/g, label: '명령조 CTA', suggestion: '로그인' },
  { re: /회원가입하세요/g, label: '명령조 CTA', suggestion: '가입하기' },
  { re: /문의해주세요/g, label: '기계적 CTA', suggestion: '문의하기' },
  { re: /구매하세요/g, label: '명령조 CTA', suggestion: '구매하기' },
  { re: /지금\s*확인하세요/g, label: '재촉 CTA', suggestion: '확인하기' },
  { re: /할\s*수\s*있습니다/g, label: '딱딱한 종결', suggestion: '할 수 있어요' },
  { re: /에 대해(서)?/g, label: '번역투 조사구', suggestion: '에 관해' },
  { re: /진행하기/g, label: '기계적 CTA', suggestion: '계속하기' },
  { re: /완료되었습니다/g, label: '수동태 종결', suggestion: '완료됐어요' },
  { re: /시작되었습니다/g, label: '수동태 종결', suggestion: '시작됐어요' },
];

const FORMAL_RE = /(습니다|입니다|합니다|됩니다|랍니다)(?=[\s.!?)\]}"'”’…]|$)/;
const POLITE_RE = /(해요|예요|에요|아요|어요|돼요)(?=[\s.!?)\]}"'”’…]|$)/;

function hasDataCopyOk(unit) {
  const chain = unit.ancestors || [];
  for (const el of chain) {
    if (el.attrs && el.attrs['data-copy'] === 'ok') return true;
  }
  return false;
}

export default {
  id: 'hangul/ai-copy',
  defaultSeverity: 'warn',
  description: 'AI 번역투·기계적 CTA 사전(21개), 합쇼체·해요체 혼용, 20자 초과 버튼 문구를 감지합니다.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangulai-copy',
  run(ctx) {
    const { project, options } = ctx;
    const maxButtonLength = options.maxButtonLength ?? 20;
    const tone = options.tone ?? 'haeyo';
    const out = [];
    const toneByFile = new Map();

    for (const t of project.texts) {
      if (!['text', 'md', 'attr', 'expr'].includes(t.kind)) continue;
      if (!/[\uAC00-\uD7A3]/.test(t.text)) continue;
      if (hasDataCopyOk(t)) continue;
      const text = t.text;

      // dictionary
      for (const entry of DICTIONARY) {
        entry.re.lastIndex = 0;
        let m;
        while ((m = entry.re.exec(text)) !== null) {
          out.push({
            file: t.file,
            line: t.line,
            column: t.column + m.index,
            message: `AI 번역투·기계적 표현(${entry.label}): "${m[0]}" → "${entry.suggestion}"`,
            snippet: text.slice(Math.max(0, m.index - 8), m.index + m[0].length + 8).replace(/\s+/g, ' ').trim(),
            suggestion: entry.suggestion,
          });
        }
      }

      // long button label
      if (t.kind === 'text' && (t.ancestors || []).some((el) => el.tag === 'button')) {
        const len = [...text.replace(/\s+/g, ' ').trim()].length;
        if (len > maxButtonLength) {
          out.push({
            file: t.file,
            line: t.line,
            column: t.column,
            message: `버튼 문구가 ${len}자 — ${maxButtonLength}자 이하 권장 (동사 하나로 줄이세요)`,
            snippet: text.trim().slice(0, 40),
            suggestion: '동사 하나로 20자 이하 (예: 시작하기)',
          });
        }
      }

      // tone mixing (formal 합쇼체 + polite 해요체 in the same file)
      if (tone !== 'off' && (t.kind === 'text' || t.kind === 'attr' || t.kind === 'expr')) {
        if (!toneByFile.has(t.file)) toneByFile.set(t.file, { formal: null, polite: null });
        const rec = toneByFile.get(t.file);
        const fm = FORMAL_RE.exec(text);
        if (fm && !rec.formal) rec.formal = { line: t.line, column: t.column + fm.index, match: fm[0] };
        const pm = POLITE_RE.exec(text);
        if (pm && !rec.polite) rec.polite = { line: t.line, column: t.column + pm.index, match: pm[0] };
      }
    }

    if (tone !== 'off') {
      for (const [file, rec] of toneByFile) {
        if (rec.formal && rec.polite) {
          out.push({
            file,
            line: rec.formal.line,
            column: rec.formal.column,
            message: `합쇼체('${rec.formal.match}'…)와 해요체('${rec.polite.match}'…)가 섞여 있습니다 — 해요체로 통일하세요`,
            snippet: `${rec.formal.match} … ${rec.polite.match}`,
            suggestion: '해요체 통일 (예: ~해요 / ~이에요)',
          });
        }
      }
    }
    return out;
  },
};

export { DICTIONARY };
