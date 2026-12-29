// hangul/font-stack — Korean-capable font + generic family in every font-family stack.
const HANGUL_FONTS = [
  'pretendard', 'noto sans kr', 'noto sans cjk kr', 'noto serif kr', 'noto sans korean',
  'apple sd gothic neo', 'malgun gothic', 'suit', 'spoqa han sans neo', 'spoqa han sans',
  'nanum gothic', 'nanum myeongjo', 'nanum barun gothic', 'ibm plex sans kr', 'gothic a1',
  'do hyeon', 'black han sans', 'jua', 'source han sans kr', 'noto sans', 'nanum square',
];
const GENERIC = ['sans-serif', 'serif', 'monospace', 'system-ui', 'ui-sans-serif', 'ui-serif', 'cursive', 'fantasy', '-apple-system', 'blinkmacsystemfont', 'emoji'];

export function splitFontList(value) {
  return String(value || '')
    .split(',')
    .map((f) => f.trim().replace(/^["']|["']$/g, '').toLowerCase())
    .filter(Boolean);
}

export default {
  id: 'hangul/font-stack',
  defaultSeverity: 'warn',
  description: 'lang=ko 화면의 폰트 스택에 한글 폰트(Pretendard·Noto Sans KR 등)와 generic family 포함.',
  docs: 'https://github.com/zciop/hangul-ui-lint#hangulfont-stack',
  run(ctx) {
    const { project } = ctx;
    if (!project.hasKorean) return [];
    const out = [];
    for (const rule of project.cssRules) {
      for (const d of rule.decls) {
        if (d.prop !== 'font-family') continue;
        const v = d.value.trim().toLowerCase();
        if (!v || /^(inherit|initial|unset|revert|var\()/.test(v)) continue;
        const fonts = splitFontList(d.value);
        if (fonts.some((f) => f === 'monospace')) continue; // code contexts
        const hasHangul = fonts.some((f) => HANGUL_FONTS.some((hf) => f === hf || f.includes(hf)));
        const hasGeneric = fonts.some((f) => GENERIC.includes(f));
        if (!hasHangul) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `한글 폰트가 폰트 스택에 없습니다 — 영문 전용 폰트만 지정하면 시스템 폴백마다 자간·굵기가 달라집니다 (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { font-family: ${d.value} }`.trim(),
            suggestion: 'font-family: Pretendard, "Noto Sans KR", system-ui, sans-serif;',
          });
        } else if (!hasGeneric) {
          out.push({
            file: rule.file, line: d.line, column: d.column,
            message: `generic 폰트 패밀리(sans-serif)가 빠졌습니다 (${rule.selector || 'inline'})`,
            snippet: `${rule.selector} { font-family: ${d.value} }`.trim(),
            suggestion: 'font-family: Pretendard, "Noto Sans KR", system-ui, sans-serif;',
          });
        }
      }
    }
    return out;
  },
};
