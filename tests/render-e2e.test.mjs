// render-e2e.test.mjs — `--render` Playwright E2E: 실제 Chromium으로 bad/good 픽스처를 재서 8룰 검증 + CLI 통합.
//
// 필요(선택):
//   npm i -D playwright  (또는 HANGUL_RENDER_RESOLVE=/path/to/node_modules)
//   HANGUL_RENDER_CHROMIUM=/path/to/chrome  (playwright 브라우저를 자동 설치했다면 생략)
// 실행: node --test tests/render-e2e.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runRenderLint, parseViewports } from '../src/render/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const BAD = path.join(ROOT, 'examples', 'render-bad', 'index.html');
const GOOD = path.join(ROOT, 'examples', 'render-good', 'index.html');
const SHOTS = path.join(HERE, 'shots');
const VIEWPORTS = parseViewports('1280x900,390x844');

let available = true;
let skipReason = '';
try {
  await runRenderLint({ target: GOOD, viewports: [{ width: 800, height: 600, label: 'probe' }] });
} catch (e) {
  available = false;
  skipReason = e.code === 'NO_PLAYWRIGHT'
    ? 'Playwright 없음 — npm i -D playwright 또는 HANGUL_RENDER_RESOLVE 지정'
    : `렌더 실행 실패: ${e.message}`;
}

function run(t, name, fn) {
  return test(name, async () => {
    if (!available) return t.skip(skipReason);
    await fn();
  });
}

// ---------------------------------------------------------------- bad 픽스처: 8룰 전부
await run(test, 'bad 픽스처: 렌더 룰 8개가 모두 잡힌다', async () => {
  const res = await runRenderLint({ target: BAD, viewports: VIEWPORTS, screenshotDir: SHOTS });
  const fired = new Set(res.findings.map((f) => f.ruleId));
  for (const id of [
    'render/word-break-mid', 'render/overflow', 'render/orphan-line', 'render/contrast',
    'render/font-size', 'render/line-length', 'render/target-size', 'render/text-clipped',
  ]) {
    assert.ok(fired.has(id), `${id} 가 안 잡혔습니다 — 실제: ${[...fired].join(', ')}`);
  }
  assert.equal(res.summary.rulesViolated, 8);
  assert.ok(res.score < 100);
  assert.equal(res.viewports.length, 2);
  assert.equal(res.findings.every((f) => /^\[(1280px|390px-mobile)\]/.test(f.message)), true);
  const shots = fs.readdirSync(SHOTS).filter((f) => f.endsWith('.png'));
  assert.ok(shots.length >= 2, `스크린샷 ${shots.length}장`);
  assert.ok(res.screenshots.length === 2);
});

await run(test, 'bad 픽스처: 390px 넘침은 모바일 뷰포트에서만, 대비·글자크기는 두 뷰포트 모두', async () => {
  const res = await runRenderLint({ target: BAD, viewports: VIEWPORTS });
  const over = res.findings.filter((f) => f.ruleId === 'render/overflow');
  assert.equal(over.length, 1);
  assert.match(over[0].message, /390px-mobile/);
  const contrast = res.findings.filter((f) => f.ruleId === 'render/contrast');
  assert.equal(contrast.length, 2); // 1280 + 390
  assert.match(contrast[0].message, /3\.45:1/);
  const font = res.findings.filter((f) => f.ruleId === 'render/font-size');
  assert.ok(font.length >= 2);
});

await run(test, 'bad 픽스처: finding 은 SARIF 가능한 모양(파일 경로·DOM 경로·제안)', async () => {
  const res = await runRenderLint({ target: BAD, viewports: [{ width: 390, height: 844, label: 'mobile' }] });
  const f = res.findings.find((x) => x.ruleId === 'render/contrast');
  assert.ok(f);
  assert.equal(f.file, `file://${BAD}`);
  assert.equal(f.line, 1);
  assert.ok(f.selector.includes('p.low'));
  assert.ok(f.suggestion.length > 3);
});

// ---------------------------------------------------------------- good 픽스처: 0건
await run(test, 'good 픽스처: 두 뷰포트 모두 0건 · 100점', async () => {
  const res = await runRenderLint({ target: GOOD, viewports: VIEWPORTS });
  assert.deepEqual(res.findings.map((f) => `${f.ruleId} ${f.message}`), []);
  assert.equal(res.score, 100);
  assert.equal(res.counts.errors + res.counts.warnings + res.counts.infos, 0);
  assert.ok(res.viewports.every((v) => v.score === 100));
});

// ---------------------------------------------------------------- 무시·설정
await run(test, 'data-rule-ignore / 설정 off 가 실제 렌더에서도 먹는다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hangul-render-'));
  const file = path.join(dir, 'ignore.html');
  fs.writeFileSync(file, `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>body{font-size:16px;color:#222;background:#fff}</style></head>
<body>
  <div data-rule-ignore="render/font-size"><p style="font-size:9px">무시되는 아주 작은 글씨</p></div>
  <p style="font-size:9px">잡히는 아주 작은 글씨</p>
</body></html>`, 'utf8');
  const res = await runRenderLint({ target: file, viewports: [{ width: 1280, height: 900, label: 'd' }] });
  const fsFindings = res.findings.filter((f) => f.ruleId === 'render/font-size');
  assert.equal(fsFindings.length, 1, JSON.stringify(fsFindings.map((f) => f.message)));
  assert.match(fsFindings[0].snippet, /잡히는/);
  assert.ok(!fsFindings[0].snippet.includes('무시되는'));

  const off = await runRenderLint({
    target: BAD,
    viewports: [{ width: 1280, height: 900, label: 'd' }],
    rules: { 'render/font-size': 'off', 'render/contrast': 'info' },
  });
  assert.equal(off.findings.filter((f) => f.ruleId === 'render/font-size').length, 0);
  const contrast = off.findings.filter((f) => f.ruleId === 'render/contrast');
  assert.equal(contrast[0].severity, 'info');
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- CLI 통합
function cli(args) {
  return spawnSync(process.execPath, [path.join(ROOT, 'src', 'index.mjs'), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env },
    timeout: 120000,
  });
}

await run(test, 'CLI: --render --format json 이 render 섹션과 합쳐진 issues 를 낸다', async () => {
  const r = cli(['examples/render-bad', '--render', '--format', 'json']);
  assert.equal(r.status, 1, r.stderr); // 렌더 error 때문에 실패 코드
  const out = JSON.parse(r.stdout);
  assert.ok(out.render, 'render 섹션이 없습니다');
  assert.ok(out.render.findings.length >= 8);
  assert.ok(out.issues.some((i) => i.ruleId === 'render/contrast'));
  assert.equal(out.render.viewports.length, 2);
  assert.ok(out.score <= 100);
});

await run(test, 'CLI: --render text 출력에 렌더 룰 섹션', async () => {
  const r = cli(['examples/render-bad', '--render', '--no-color']);
  assert.match(r.stdout, /렌더 룰 \(--render/);
  assert.match(r.stdout, /render\/word-break-mid/);
  assert.match(r.stdout, /@ html.*> body/);
});

await run(test, 'CLI: good 픽스처 --render 는 exit 0 · 렌더 위반 없음', async () => {
  const r = cli(['examples/render-good', '--render', '--format', 'json']);
  const out = JSON.parse(r.stdout);
  assert.equal(out.render.findings.length, 0);
  assert.equal(r.status, 0, r.stdout.slice(0, 400));
});

await run(test, 'CLI: --render-rules 가 렌더 룰 8개를 나열', async () => {
  const r = cli(['--render-rules']);
  assert.equal(r.status, 0);
  assert.equal((r.stdout.match(/^render\//gm) || []).length, 8);
});

await run(test, 'CLI: --render-viewports 형식 오류는 exit 2', async () => {
  const r = cli(['examples/render-bad', '--render', '--render-viewports', 'abc']);
  assert.equal(r.status, 2);
  assert.match(r.stderr + r.stdout, /뷰포트 형식/);
});
