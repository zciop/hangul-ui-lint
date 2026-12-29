import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintFiles, byRule, KOREAN_TEXT } from './helpers.mjs';
import { computeScore } from '../src/api.mjs';

const page = (style, body) => `<!doctype html><html lang="ko"><head><style>${style}</style></head><body>${body}</body></html>`;

// ---------------------------------------------------------------- keep-all
test('hangul/keep-all: word-break: normal fires', () => {
  const r = lintFiles({ 'index.html': page('.card p { word-break: normal; }', KOREAN_TEXT) });
  const hits = byRule(r, 'hangul/keep-all');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].severity, 'error');
  assert.match(hits[0].suggestion, /keep-all/);
});

test('hangul/keep-all: no word-break at all + long Korean text fires heuristic once per file', () => {
  const r = lintFiles({ 'index.html': page('.card { color: #111; }', `<p>${'가'.repeat(25)}</p><p>${'나'.repeat(25)}</p>`) });
  assert.equal(byRule(r, 'hangul/keep-all').length, 1);
});

test('hangul/keep-all: keep-all present → clean; short text → clean; non-Korean → clean', () => {
  assert.equal(byRule(lintFiles({ 'a.html': page('body { word-break: keep-all; }', KOREAN_TEXT) }), 'hangul/keep-all').length, 0);
  assert.equal(byRule(lintFiles({ 'a.html': page('p { color: #111; }', '<p>짧은 글</p>') }), 'hangul/keep-all').length, 0);
  assert.equal(byRule(lintFiles({ 'a.css': '.x { word-break: normal; }' }), 'hangul/keep-all').length, 0);
});

test('hangul/keep-all: inline style attribute and next-line ignore directive', () => {
  const r = lintFiles({ 'a.html': `<p style="word-break: normal">${KOREAN_TEXT}</p>` });
  assert.equal(byRule(r, 'hangul/keep-all').length, 1);
  const ignored = lintFiles({
    'a.html': page('/* hangul-ui-lint-disable-next-line hangul/keep-all */\n.card p { word-break: normal; }', KOREAN_TEXT),
  });
  assert.equal(byRule(ignored, 'hangul/keep-all').length, 0);
});

// ---------------------------------------------------------------- break-all
test('hangul/break-all: CSS break-all fires only with Korean in the project', () => {
  const withKo = lintFiles({ 'a.html': page('.desc { word-break: break-all; }', KOREAN_TEXT) });
  const hits = byRule(withKo, 'hangul/break-all');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].severity, 'error');
  const noKo = lintFiles({ 'a.html': page('.desc { word-break: break-all; }', '<p>hello world</p>') });
  assert.equal(byRule(noKo, 'hangul/break-all').length, 0);
});

test('hangul/break-all: Tailwind class break-all on JSX', () => {
  const r = lintFiles({
    'Card.tsx': 'export const Card = () => <div className="row break-all"><p>한글 문장</p></div>;',
  });
  const hits = byRule(r, 'hangul/break-all');
  assert.equal(hits.length, 1);
  assert.match(hits[0].message, /break-all/);
  const ok = lintFiles({ 'Card.tsx': 'export const Card = () => <div className="break-keep"><p>한글 문장</p></div>;' });
  assert.equal(byRule(ok, 'hangul/break-all').length, 0);
});

// ---------------------------------------------------------------- line-height
test('hangul/line-height: thresholds', () => {
  const hit = (style) => byRule(lintFiles({ 'a.html': page(style, KOREAN_TEXT) }), 'hangul/line-height');
  assert.equal(hit('body { line-height: 1.2; }').length, 1);
  assert.equal(hit('body { line-height: 1.4; }').length, 1);
  assert.equal(hit('body { line-height: 1.6; }').length, 0);
  assert.equal(hit('h1 { line-height: 1.3; }').length, 0); // heading range
  assert.equal(hit('h1 { line-height: 1.2; }').length, 1); // heading too tight
  assert.equal(hit('body { line-height: normal; }').length, 0);
  assert.equal(hit('body { font-size: 16px; line-height: 20px; }').length, 1); // 1.25 ratio
  assert.equal(hit('body { font-size: 16px; line-height: 26px; }').length, 0); // 1.625
  assert.equal(hit('body { line-height: 140%; }').length, 1);
  assert.equal(hit('body { line-height: 2.6; }').length, 1);
});

// ---------------------------------------------------------------- letter-spacing
test('hangul/letter-spacing: positive tracking warns, -0.01em passes', () => {
  const hit = (style) => byRule(lintFiles({ 'a.html': page(style, KOREAN_TEXT) }), 'hangul/letter-spacing');
  assert.equal(hit('body { letter-spacing: 0.08em; }').length, 1);
  assert.equal(hit('body { letter-spacing: 0.031em; }').length, 1);
  assert.equal(hit('body { letter-spacing: 0.03em; }').length, 0);
  assert.equal(hit('body { letter-spacing: -0.01em; }').length, 0);
  assert.equal(hit('body { letter-spacing: -0.05em; }').length, 1);
  assert.equal(hit('body { font-size: 16px; letter-spacing: 4px; }').length, 1); // 0.25em
  assert.equal(hit('body { letter-spacing: normal; }').length, 0);
});

// ---------------------------------------------------------------- line-length
test('hangul/line-length: max-width em/ch approximation', () => {
  const hit = (style) => byRule(lintFiles({ 'a.html': page(style, KOREAN_TEXT) }), 'hangul/line-length');
  assert.equal(hit('.p { max-width: 60em; }').length, 1);
  assert.equal(hit('.p { max-width: 38em; }').length, 0);
  assert.equal(hit('.p { max-width: 40em; }').length, 0);
  assert.equal(hit('.p { max-width: 100ch; }').length, 1); // ≈50 Korean chars
  assert.equal(hit('.p { max-width: 60ch; }').length, 0); // ≈30
  assert.equal(hit('.p { max-width: 900px; }').length, 0);
});

// ---------------------------------------------------------------- min-font-size
test('hangul/min-font-size: 11px error, 13px warn, caption exemption', () => {
  const hit = (style) => byRule(lintFiles({ 'a.html': page(style, KOREAN_TEXT) }), 'hangul/min-font-size');
  const tiny = hit('.tiny { font-size: 11px; }');
  assert.equal(tiny.length, 1);
  assert.equal(tiny[0].severity, 'error');
  assert.equal(hit('body { font-size: 13px; }')[0].severity, 'warn');
  assert.equal(hit('.caption { font-size: 13px; }').length, 0);
  assert.equal(hit('.caption { font-size: 11px; }').length, 1);
  assert.equal(hit('body { font-size: 16px; }').length, 0);
  assert.equal(hit('body { font-size: 1rem; }').length, 0);
  assert.equal(hit('body { font-size: 0.8rem; }')[0].severity, 'warn'); // 12.8px
});

// ---------------------------------------------------------------- font-stack
test('hangul/font-stack: Latin-only stack warns; Hangul + generic passes', () => {
  const hit = (style) => byRule(lintFiles({ 'a.html': page(style, KOREAN_TEXT) }), 'hangul/font-stack');
  assert.equal(hit('body { font-family: Inter, Arial, sans-serif; }').length, 1);
  assert.equal(hit('body { font-family: "Pretendard", "Noto Sans KR", sans-serif; }').length, 0);
  assert.equal(hit('body { font-family: "Noto Sans KR"; }').length, 1); // no generic
  assert.equal(hit('body { font-family: "Apple SD Gothic Neo", sans-serif; }').length, 0);
  assert.equal(hit('code { font-family: ui-monospace, monospace; }').length, 0);
  assert.equal(hit('body { font-family: var(--font-sans); }').length, 0);
});

// ---------------------------------------------------------------- particle-split
test('hangul/particle-split: <b>사장</b>님이 fires, <b>사장님이</b> passes', () => {
  const r1 = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p><b>사장</b>님이 추천해요</p>') });
  const h1 = byRule(r1, 'hangul/particle-split');
  assert.equal(h1.length, 1);
  assert.match(h1[0].message, /'님이'/);
  const r2 = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p><b>사장님이</b> 추천해요</p>') });
  assert.equal(byRule(r2, 'hangul/particle-split').length, 0);
  const r3 = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<pre><b>사장</b>님이</pre>') });
  assert.equal(byRule(r3, 'hangul/particle-split').length, 0);
  const r4 = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p><span>단어</span>랑 놀아요</p>') });
  assert.equal(byRule(r4, 'hangul/particle-split').length, 0);
});

// ---------------------------------------------------------------- josa-mismatch
test('hangul/josa-mismatch: fires on 받침 mismatch in HTML text, not in attributes', () => {
  const r = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p>고양를 위한 간식, 학생가 좋아해요. 사장님이 고른 빵이에요.</p>') });
  const hits = byRule(r, 'hangul/josa-mismatch');
  assert.deepEqual(hits.map((h) => h.suggestion), ['고양을', '학생이']);
  assert.equal(hits[0].severity, 'warn');
});

// ---------------------------------------------------------------- typographic-quotes
test('hangul/typographic-quotes: straight quotes and ... → curly and …', () => {
  const r = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p>"신선한 재료"로 만든 메뉴...</p>') });
  const hits = byRule(r, 'hangul/typographic-quotes');
  assert.equal(hits.length, 2);
  assert.equal(hits[0].severity, 'info');
  const clean = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p>“신선한 재료”로 만든 메뉴…</p>') });
  assert.equal(byRule(clean, 'hangul/typographic-quotes').length, 0);
  // attributes are not prose
  const attr = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<img alt=\'"빵" 사진\' src="a.png">') });
  assert.equal(byRule(attr, 'hangul/typographic-quotes').length, 0);
});

// ---------------------------------------------------------------- spacing-consistency
test('hangul/spacing-consistency: mixed 3개 / 3 개 → info', () => {
  const r = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p>3 개의 메뉴와 5개 사이드</p>') });
  const hits = byRule(r, 'hangul/spacing-consistency');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].severity, 'info');
  assert.match(hits[0].suggestion, /^3개$/);
  const clean = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p>3개의 메뉴와 5개 사이드</p>') });
  assert.equal(byRule(clean, 'hangul/spacing-consistency').length, 0);
  const spacedOnly = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p>3 개의 메뉴</p>') });
  assert.equal(byRule(spacedOnly, 'hangul/spacing-consistency').length, 1);
});

// ---------------------------------------------------------------- tabular-nums
test('hangul/tabular-nums: numeric table without tabular-nums warns', () => {
  const table = '<table class="stats"><tr><td>1,200</td><td>3,450</td><td>98</td></tr></table>';
  const bad = lintFiles({ 'a.html': page('body { word-break: keep-all; }', table) });
  const hits = byRule(bad, 'hangul/tabular-nums');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].severity, 'warn');
  const good = lintFiles({ 'a.html': page('body { word-break: keep-all; } .stats { font-variant-numeric: tabular-nums; }', table) });
  assert.equal(byRule(good, 'hangul/tabular-nums').length, 0);
  const twoNums = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<table class="stats"><tr><td>1</td><td>2</td></tr></table>') });
  assert.equal(byRule(twoNums, 'hangul/tabular-nums').length, 0);
});

// ---------------------------------------------------------------- contrast
test('kwcag/contrast: 3.45:1 caption fails 4.5:1, suggestion reaches 4.5:1', () => {
  const r = lintFiles({ 'a.html': page('.caption { color: #8a8a8a; background-color: #ffffff; font-size: 12px; }', KOREAN_TEXT) });
  const hits = byRule(r, 'kwcag/contrast');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].severity, 'error');
  assert.match(hits[0].message, /3\.45:1/);
  assert.match(hits[0].message, /4\.5:1/);
  assert.equal(hits[0].data.ratio.toFixed(2), '3.45');
  const m = /color: (#[0-9A-F]{6}) \((\d+\.\d+):1\)/.exec(hits[0].suggestion);
  assert.ok(m, hits[0].suggestion);
  assert.ok(parseFloat(m[2]) >= 4.5, m[2]);
  assert.notEqual(m[1], '#8A8A8A');
});

test('kwcag/contrast: large text thresholds (24px, or 18.66px bold → 3:1)', () => {
  const large = lintFiles({ 'a.html': page('.big { color: #8a8a8a; background: #fff; font-size: 24px; }', KOREAN_TEXT) });
  assert.equal(byRule(large, 'kwcag/contrast').length, 0); // 3.45 >= 3
  const bold = lintFiles({ 'a.html': page('.big { color: #8a8a8a; background: #fff; font-size: 19px; font-weight: 700; }', KOREAN_TEXT) });
  assert.equal(byRule(bold, 'kwcag/contrast').length, 0);
  const normal = lintFiles({ 'a.html': page('.big { color: #8a8a8a; background: #fff; font-size: 19px; font-weight: 400; }', KOREAN_TEXT) });
  assert.equal(byRule(normal, 'kwcag/contrast').length, 1);
  const tinyLarge = lintFiles({ 'a.html': page('.big { color: #8a8a8a; background: #fff; font-size: 16px; }', KOREAN_TEXT) });
  assert.equal(byRule(tinyLarge, 'kwcag/contrast').length, 1);
});

test('kwcag/contrast: alpha compositing, inline style, body background fallback, skip var()', () => {
  const alpha = lintFiles({ 'a.html': page('.x { color: rgba(0, 0, 0, 0.5); background: #ffffff; }', KOREAN_TEXT) });
  assert.equal(byRule(alpha, 'kwcag/contrast').length, 1);
  const inline = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p style="color: #8a8a8a; background: #ffffff">한글 문장</p>') });
  assert.equal(byRule(inline, 'kwcag/contrast').length, 1);
  const fallback = lintFiles({ 'a.html': page('body { background-color: #000000; } .x { color: #333333; }', KOREAN_TEXT) });
  assert.equal(byRule(fallback, 'kwcag/contrast').length, 1);
  const skip = lintFiles({ 'a.html': page('.x { color: var(--fg); background: #fff; }', KOREAN_TEXT) });
  assert.equal(byRule(skip, 'kwcag/contrast').length, 0);
  const noBg = lintFiles({ 'a.html': page('.x { color: #8a8a8a; }', KOREAN_TEXT) });
  assert.equal(byRule(noBg, 'kwcag/contrast').length, 0); // cannot determine background → skip
});

// ---------------------------------------------------------------- focus-visible
test('kwcag/focus-visible: outline:none without :focus-visible replacement fails', () => {
  const bad = lintFiles({ 'a.html': page('button { outline: none; }', KOREAN_TEXT) });
  assert.equal(byRule(bad, 'kwcag/focus-visible').length, 1);
  assert.equal(byRule(bad, 'kwcag/focus-visible')[0].severity, 'error');
  const good = lintFiles({ 'a.html': page('button:focus { outline: none; } button:focus-visible { outline: 2px solid #111; outline-offset: 2px; }', KOREAN_TEXT) });
  assert.equal(byRule(good, 'kwcag/focus-visible').length, 0);
  const fvNone = lintFiles({ 'a.html': page(':focus-visible { outline: none; }', KOREAN_TEXT) });
  assert.equal(byRule(fvNone, 'kwcag/focus-visible').length, 1);
  const fvShadow = lintFiles({ 'a.html': page(':focus-visible { outline: none; box-shadow: 0 0 0 2px #111; }', KOREAN_TEXT) });
  assert.equal(byRule(fvShadow, 'kwcag/focus-visible').length, 0);
  const zero = lintFiles({ 'a.html': page('a:focus { outline: 0; }', KOREAN_TEXT) });
  assert.equal(byRule(zero, 'kwcag/focus-visible').length, 1);
});

// ---------------------------------------------------------------- target-size
test('kwcag/target-size: small interactive targets warn; 44px passes; non-interactive ignored', () => {
  const hit = (style) => byRule(lintFiles({ 'a.html': page(style, KOREAN_TEXT) }), 'kwcag/target-size');
  assert.equal(hit('.chip-close { width: 28px; height: 28px; }').length, 1);
  assert.equal(hit('.btn { min-width: 44px; min-height: 44px; }').length, 0);
  assert.equal(hit('.btn { width: 40px; height: 48px; }').length, 1);
  assert.equal(hit('.card { width: 20px; height: 20px; }').length, 0);
  assert.equal(hit('button { width: 100%; height: 48px; }').length, 0);
  assert.equal(hit('.btn { min-height: 2.5rem; }').length, 1); // 40px
  assert.equal(hit('.btn { min-height: 2.75rem; }').length, 0); // 44px
});

// ---------------------------------------------------------------- ai-copy
test('hangul/ai-copy: dictionary, tone mix, long button, data-copy="ok"', () => {
  const r = lintFiles({
    'a.html': page('body { word-break: keep-all; }', '<p>당신의 취향에 맞는 메뉴를 지금 시작해보세요</p><button>지금 시작해보세요! 버튼을 클릭하십시오</button><p>이 서비스는 좋습니다. 정말 편리해요.</p>'),
  });
  const hits = byRule(r, 'hangul/ai-copy');
  const msgs = hits.map((h) => h.message).join('\n');
  assert.match(msgs, /당신의/);
  assert.match(msgs, /시작해보세요/);
  assert.match(msgs, /클릭하십시오/);
  assert.match(msgs, /버튼 문구가 21자/);
  assert.match(msgs, /합쇼체/);
  assert.equal(hits.every((h) => h.severity === 'warn'), true);

  const ok = lintFiles({
    'a.html': page('body { word-break: keep-all; }', '<p data-copy="ok">당신의 취향에 맞는 메뉴를 확인해보세요</p><button>주문하기</button><p>가격은 매일 바뀌어요.</p>'),
  });
  assert.equal(byRule(ok, 'hangul/ai-copy').length, 0);
  const spaced = lintFiles({ 'a.html': page('body { word-break: keep-all; }', '<p>상품을 확인해 보세요</p>') });
  assert.equal(byRule(spaced, 'hangul/ai-copy').length, 0);
});

// ---------------------------------------------------------------- config & score
test('config: severity override, off, options, unknown rule id', () => {
  const files = { 'a.html': page('.card p { word-break: normal; } body { letter-spacing: 0.08em; }', KOREAN_TEXT) };
  const off = lintFiles(files, { config: { rules: { 'hangul/keep-all': 'off', 'hangul/letter-spacing': 'error' } } });
  assert.equal(byRule(off, 'hangul/keep-all').length, 0);
  assert.equal(byRule(off, 'hangul/letter-spacing')[0].severity, 'error');

  const opts = lintFiles({ 'a.html': page('body { letter-spacing: 0.05em; }', KOREAN_TEXT) }, { config: { rules: { 'hangul/letter-spacing': ['warn', { maxEm: 0.06 }] } } });
  assert.equal(byRule(opts, 'hangul/letter-spacing').length, 0);

  const unknown = lintFiles(files, { config: { rules: { 'hangul/does-not-exist': 'error' } } });
  assert.deepEqual(unknown.unknownRules, ['hangul/does-not-exist']);
});

test('score: 100 - (error*8 + warn*3 + info*1), clamped 0..100', () => {
  assert.equal(computeScore({ errors: 0, warnings: 0, infos: 0 }), 100);
  assert.equal(computeScore({ errors: 1, warnings: 1, infos: 1 }), 88);
  assert.equal(computeScore({ errors: 13, warnings: 0, infos: 0 }), 0);
});

test('scanner: markdown code fences and inline code are masked; SCSS nesting combines selectors', () => {
  const md = lintFiles({
    'a.md': '# 제목\n\n```\n<div><b>사장</b>님이 "인용" 3 개</div>\n```\n\n본문에 `"코드"` 는 무시.\n\n실제 문장은 "인용" 이에요.\n',
  });
  const tq = byRule(md, 'hangul/typographic-quotes');
  assert.equal(tq.length, 1);
  const scss = lintFiles({ 'a.scss': '.card { .title { word-break: break-all; } }', 'b.html': page('', KOREAN_TEXT) });
  const hits = byRule(scss, 'hangul/break-all');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].file, 'a.scss');
  assert.match(hits[0].message, /\.card \.title/);
});

test('scanner: data-rule-ignore on an element suppresses its rules only', () => {
  const r = lintFiles({
    'a.html': page(
      'body { word-break: keep-all; }',
      '<section data-rule-ignore="hangul/ai-copy"><p>당신의 취향에 맞게 시작해보세요</p><p>고양를 위한 간식</p></section>',
    ),
  });
  assert.equal(byRule(r, 'hangul/ai-copy').length, 0);
  assert.equal(byRule(r, 'hangul/josa-mismatch').length, 1);
});
