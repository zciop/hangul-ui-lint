// render-rules.test.mjs — `--render` 렌더 룰 8개 단위 테스트 (브라우저 없이 합성 measurement 로 판정만 검증).
// 실행: node --test tests/render-rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runRenderRules, RENDER_RULES, RENDER_RULE_MAP, ignored } from '../src/render/render-rules.mjs';

const BLACK = { r: 34, g: 34, b: 34 };
const WHITE = { r: 255, g: 255, b: 255 };

function block(over = {}) {
  return Object.assign({
    path: 'body > p:nth-of-type(1)', tag: 'p', text: '본문 문장입니다', ignore: '',
    rect: { x: 0, y: 0, width: 320, height: 60 },
    fontSize: 16, lineHeight: 27, fontWeight: 400,
    color: BLACK, bg: WHITE, bgSource: 'default:white',
    wordBreak: 'keep-all', whiteSpace: 'normal', overflowX: 'visible', textOverflow: 'clip', lineClamp: 0,
    lineCount: 2, lines: [{ index: 0, chars: 18, text: '본문 문장입니다', width: 300 }, { index: 1, chars: 14, text: '둘째 줄', width: 220 }],
    lastLineChars: 14, brokenWords: [],
    scrollWidth: 320, clientWidth: 320, textTruncated: false,
  }, over);
}

function measurement(blocks, over = {}) {
  return Object.assign({
    url: 'file:///fixtures/page.html',
    title: 'fixture',
    viewport: { width: 1280, height: 900, dpr: 1 },
    doc: { scrollWidth: 1280, clientWidth: 1280 },
    blocks, targets: [], overflowers: [],
  }, over);
}

function run(blocks, opts = {}, mOver = {}) {
  return runRenderRules(measurement(blocks, mOver), opts);
}
const ids = (res) => res.findings.map((f) => f.ruleId);

// ---------------------------------------------------------------- 등록·메타
test('렌더 룰은 8개이고 id·severity·run 이 갖춰져 있다', () => {
  assert.equal(RENDER_RULES.length, 8);
  for (const r of RENDER_RULES) {
    assert.match(r.id, /^render\//);
    assert.ok(['error', 'warn', 'info'].includes(r.defaultSeverity));
    assert.equal(typeof r.run, 'function');
    assert.ok(r.description.length > 5);
  }
  assert.deepEqual([...RENDER_RULE_MAP.keys()].sort(), RENDER_RULES.map((r) => r.id).sort());
});

test('모두 통과하면 점수 100 · 위반 룰 0', () => {
  const res = run([block()]);
  assert.equal(res.findings.length, 0);
  assert.equal(res.score, 100);
  assert.equal(res.summary.rulesViolated, 0);
  assert.equal(res.rules.filter((r) => r.status === 'pass').length, 8);
});

// ---------------------------------------------------------------- 1. 단어 중간 줄바꿈
test('word-break-mid: break-all 이면 error 로 잡는다', () => {
  const res = run([block({ wordBreak: 'break-all', brokenWords: [{ word: '조판간격을', parts: 2 }] })]);
  const f = res.findings.find((x) => x.ruleId === 'render/word-break-mid');
  assert.ok(f);
  assert.equal(f.severity, 'error');
  assert.match(f.message, /조판간격을/);
  assert.match(f.suggestion, /keep-all/);
});

test('word-break-mid: normal/keep-all 에서 한 곳만 끊긴 건 소음이라 건너뛴다', () => {
  assert.equal(run([block({ brokenWords: [{ word: '안쪽으로', parts: 2 }] })]).findings.length, 0);
});

test('word-break-mid: break-all 이 아니어도 두 곳 이상 끊기면 warn', () => {
  const res = run([block({ brokenWords: [{ word: '안쪽으로', parts: 2 }, { word: '읽기어렵습니다', parts: 3 }] })]);
  const f = res.findings.find((x) => x.ruleId === 'render/word-break-mid');
  assert.ok(f);
  assert.equal(f.severity, 'warn');
  assert.match(f.message, /안쪽으로/);
  assert.match(f.message, /읽기어렵습니다/);
});

// ---------------------------------------------------------------- 2. 가로 넘침
test('overflow: 문서 폭이 뷰포트를 넘으면 error + 넘친 요소 3개까지', () => {
  const res = run([block()], {}, {
    viewport: { width: 390, height: 844 },
    doc: { scrollWidth: 916, clientWidth: 390 },
    overflowers: [
      { path: 'body > div.wrap', tag: 'div', width: 480, right: 496 },
      { path: 'body > div.wrap > p', tag: 'p', width: 480, right: 496 },
    ],
  });
  const f = res.findings.find((x) => x.ruleId === 'render/overflow');
  assert.ok(f);
  assert.equal(f.severity, 'error');
  assert.match(f.message, /390px 뷰포트/);
  assert.match(f.message, /916px/);
  assert.match(f.snippet, /div\.wrap/);
});

test('overflow: 딱 맞으면(넘침 1px 이하) 통과', () => {
  const res = run([block()], {}, { viewport: { width: 390, height: 844 }, doc: { scrollWidth: 391, clientWidth: 391 } });
  assert.equal(res.findings.length, 0);
});

// ---------------------------------------------------------------- 3. 외톨이 줄
test('orphan-line: 마지막 줄 2자면 warn', () => {
  const res = run([block({
    lines: [{ index: 0, chars: 6, text: '가나다라마바', width: 96 }, { index: 1, chars: 6, text: '사아자차카타', width: 96 }, { index: 2, chars: 2, text: '파하', width: 32 }],
    lineCount: 3, lastLineChars: 2,
  })]);
  const f = res.findings.find((x) => x.ruleId === 'render/orphan-line');
  assert.ok(f);
  assert.equal(f.severity, 'warn');
  assert.match(f.message, /파하/);
});

test('orphan-line: 마지막 줄이 아주 좁으면 글자 수가 많아도 잡는다', () => {
  const res = run([block({
    lines: [{ index: 0, chars: 20, text: 'a', width: 300 }, { index: 1, chars: 6, text: '마지막', width: 30 }],
    lineCount: 2, lastLineChars: 6,
  })]);
  assert.ok(ids(res).includes('render/orphan-line'));
});

test('orphan-line: 제목(h1~h6)과 한 줄짜리·짧은 글은 건너뛴다', () => {
  const h = block({ tag: 'h1', lines: [{ index: 0, chars: 8, text: 'x', width: 200 }, { index: 1, chars: 1, text: '예', width: 16 }], lineCount: 2, lastLineChars: 1 });
  assert.equal(run([h]).findings.length, 0);
  assert.equal(run([block({ lineCount: 1, lines: [{ index: 0, chars: 1, text: '네', width: 16 }], lastLineChars: 1 })]).findings.length, 0);
  assert.equal(run([block({ text: '짧음', lines: [{ index: 0, chars: 2, text: '짧음', width: 32 }, { index: 1, chars: 1, text: '음', width: 16 }], lineCount: 2, lastLineChars: 1 })]).findings.length, 0);
});

// ---------------------------------------------------------------- 4. 실제 렌더 대비
test('contrast: 3.45:1 은 error, 고칠 색을 제안한다', () => {
  const res = run([block({ color: { r: 138, g: 138, b: 138 } })]);
  const f = res.findings.find((x) => x.ruleId === 'render/contrast');
  assert.ok(f);
  assert.equal(f.severity, 'error');
  assert.match(f.message, /3\.45:1/);
  assert.match(f.suggestion, /color: #[0-9A-F]{6}/);
});

test('contrast: 큰 글자(24px)는 3:1 기준을 쓴다', () => {
  const grey = { r: 135, g: 135, b: 135 }; // 약 3.7:1 — 작은 글자엔 부족, 큰 글자엔 충분
  assert.ok(ids(run([block({ color: grey })])).includes('render/contrast'));
  assert.equal(run([block({ color: grey, fontSize: 26 })]).findings.filter((f) => f.ruleId === 'render/contrast').length, 0);
});

test('contrast: 18.66px + 700 굵기는 큰 글자로 본다', () => {
  const mid = { r: 140, g: 140, b: 140 }; // 약 3.2:1
  assert.equal(run([block({ color: mid, fontSize: 19, fontWeight: 700 })]).findings.filter((f) => f.ruleId === 'render/contrast').length, 0);
  assert.ok(ids(run([block({ color: mid, fontSize: 19, fontWeight: 400 })])).includes('render/contrast'));
});

test('contrast: 색·배경을 못 잰 블록(이미지 배경 등)은 건너뛴다', () => {
  assert.equal(run([block({ bg: null, bgSource: 'image:body > div' })]).findings.length, 0);
  assert.equal(run([block({ color: null })]).findings.length, 0);
});

// ---------------------------------------------------------------- 5. 실제 글자 크기
test('font-size: 12px 미만은 error, 12~13.99px 는 warn', () => {
  const res = run([block({ fontSize: 10 }), block({ path: 'body > p:nth-of-type(2)', fontSize: 13 })]);
  const fs = res.findings.filter((f) => f.ruleId === 'render/font-size');
  assert.equal(fs.length, 2);
  assert.equal(fs[0].severity, 'error');
  assert.equal(fs[1].severity, 'warn');
});

test('font-size: 캡션류 선택자는 14px 미만이어도 warn 을 내지 않는다', () => {
  const res = run([block({ path: 'body > p.caption', fontSize: 12.5 })]);
  assert.equal(res.findings.length, 0);
});

// ---------------------------------------------------------------- 6. 한 줄 글자 수
test('line-length: 평균 42자면 warn (기본 40자)', () => {
  const res = run([block({ lines: [{ index: 0, chars: 54, text: 'a', width: 880 }, { index: 1, chars: 29, text: 'b', width: 470 }], lineCount: 2 })]);
  const f = res.findings.find((x) => x.ruleId === 'render/line-length');
  assert.ok(f);
  assert.match(f.message, /42자/);
  assert.match(f.suggestion, /max-width: 20em/);
});

test('line-length: 한 줄짜리 블록은 대상이 아니다', () => {
  const res = run([block({ lines: [{ index: 0, chars: 60, text: 'a', width: 960 }], lineCount: 1 })]);
  assert.equal(res.findings.length, 0);
});

// ---------------------------------------------------------------- 7. 터치 타깃
test('target-size: 24×24 는 warn, 20×20 은 error', () => {
  const res = run([block()], {}, {});
  void res;
  const m = measurement([block()], {
    targets: [
      { path: 'a.b1', tag: 'a', text: '더 보기', width: 24, height: 24, fontSize: 14 },
      { path: 'a.b2', tag: 'a', text: '닫기', width: 20, height: 20, fontSize: 14 },
      { path: 'a.b3', tag: 'a', text: '충분', width: 48, height: 48, fontSize: 16 },
    ],
  });
  const r = runRenderRules(m);
  const t = r.findings.filter((f) => f.ruleId === 'render/target-size');
  assert.equal(t.length, 2);
  assert.equal(t[0].severity, 'warn');
  assert.equal(t[1].severity, 'error');
  assert.match(t[0].message, /24×24px/);
  assert.match(t[0].message, /더 보기/);
});

// ---------------------------------------------------------------- 8. 글자 잘림
test('text-clipped: overflow hidden + 말줄임 없음이면 warn, ellipsis 면 통과', () => {
  const clipped = block({ overflowX: 'hidden', textOverflow: 'clip', scrollWidth: 309, clientWidth: 120, textTruncated: true });
  const res = run([clipped]);
  const f = res.findings.find((x) => x.ruleId === 'render/text-clipped');
  assert.ok(f);
  assert.match(f.message, /189px 잘림/);
  assert.equal(run([block({ overflowX: 'hidden', textOverflow: 'ellipsis', scrollWidth: 309, clientWidth: 120, textTruncated: true })]).findings.length, 0);
  assert.equal(run([block({ overflowX: 'hidden', lineClamp: 2, scrollWidth: 309, clientWidth: 120, textTruncated: true })]).findings.length, 0);
  assert.equal(run([block({ overflowX: 'auto', scrollWidth: 309, clientWidth: 120, textTruncated: true })]).findings.length, 0);
});

// ---------------------------------------------------------------- 무시·설정·점수
test('data-rule-ignore: 전체(*)·개별 룰·짧은 이름 모두 인정', () => {
  const all = run([block({ ignore: '*', wordBreak: 'break-all', brokenWords: [{ word: '가나다', parts: 2 }] })]);
  assert.equal(all.findings.length, 0);
  const one = run([block({ ignore: 'render/word-break-mid', wordBreak: 'break-all', brokenWords: [{ word: '가나다', parts: 2 }] })]);
  assert.equal(one.findings.length, 0);
  const shortName = run([block({ ignore: 'word-break-mid', wordBreak: 'break-all', brokenWords: [{ word: '가나다', parts: 2 }] })]);
  assert.equal(shortName.findings.length, 0);
  assert.equal(ignored({ ignore: 'render/other' }, 'render/word-break-mid'), false);
});

test('설정: severity 문자열·배열(옵션)·객체·off 를 지원한다', () => {
  const bad = [block({ fontSize: 10 })];
  // 설정에서 심각도를 명시하면 그 규칙의 모든 finding 에 그 값이 적용된다.
  assert.equal(run(bad, { rules: { 'render/font-size': 'info' } }).findings[0].severity, 'info');
  assert.equal(run(bad, { rules: { 'render/font-size': 'off' } }).findings.length, 0);
  const longBlock = [block({ lines: [{ index: 0, chars: 50, text: 'a', width: 800 }, { index: 1, chars: 50, text: 'b', width: 800 }], lineCount: 2 })];
  assert.equal(run(longBlock, { rules: { 'render/line-length': 'info' } }).findings[0].severity, 'info');
  const strict = run([block({ lines: [{ index: 0, chars: 30, text: 'a', width: 480 }, { index: 1, chars: 30, text: 'b', width: 480 }], lineCount: 2 })],
    { rules: { 'render/line-length': ['warn', { max: 25 }] } });
  assert.ok(ids(strict).includes('render/line-length'));
  const objForm = run([block({ lines: [{ index: 0, chars: 6, text: 'a', width: 96 }, { index: 1, chars: 6, text: 'b', width: 96 }, { index: 2, chars: 3, text: 'c', width: 48 }], lineCount: 3, lastLineChars: 3 })],
    { rules: { 'render/orphan-line': { severity: 'error', orphanChars: 3 } } });
  const f = objForm.findings.find((x) => x.ruleId === 'render/orphan-line');
  assert.ok(f);
  assert.equal(f.severity, 'error');
});

test('점수: error8 · warn3 · info1 가중치로 0~100 클램프', () => {
  const three = run([block({ fontSize: 10 }), block({ path: 'p.a', color: { r: 138, g: 138, b: 138 } })], {});
  assert.equal(three.counts.errors, 2);
  assert.equal(three.score, 84);
  const ten = runRenderRules(measurement(Array.from({ length: 10 }, (_, i) => block({ path: 'p.i' + i, fontSize: 9 }))));
  assert.equal(ten.score, 20); // 100 - 10×8
  const many = measurement(Array.from({ length: 14 }, (_, i) => block({ path: 'p.i' + i, fontSize: 9 })));
  assert.equal(runRenderRules(many).score, 0); // 100 - 112 → 0 클램프
});

test('finding 모양: 정적 린터와 같은 필드(ruleId·file·line·column·message·suggestion)', () => {
  const res = run([block({ fontSize: 10 })], { file: 'file:///x.html' });
  const f = res.findings[0];
  assert.equal(f.ruleId, 'render/font-size');
  assert.equal(f.file, 'file:///x.html');
  assert.equal(f.line, 1);
  assert.equal(f.column, 1);
  assert.equal(typeof f.message, 'string');
  assert.equal(typeof f.suggestion, 'string');
  assert.ok(f.domPath.startsWith('body'));
});

test('summary: 블록·타깃 수와 위반 룰 수를 센다', () => {
  const m = measurement([block({ fontSize: 10 }), block({ path: 'p.b', color: { r: 138, g: 138, b: 138 } })], {
    targets: [{ path: 'a', tag: 'a', text: 'x', width: 20, height: 20, fontSize: 12 }],
  });
  const res = runRenderRules(m);
  assert.equal(res.summary.blocks, 2);
  assert.equal(res.summary.targets, 1);
  assert.equal(res.summary.rulesViolated, 3);
  assert.equal(res.summary.rulesEnabled, 8);
});
