import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, makeProject } from './helpers.mjs';

const CLI = path.join(ROOT, 'src', 'index.mjs');
// 버전은 package.json 을 단일 출처로 본다(릴리스마다 테스트를 고치지 않도록).
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

function runCli(args, { cwd = ROOT } = {}) {
  const res = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('CLI: --version and --help', () => {
  const v = runCli(['--version']);
  assert.equal(v.code, 0);
  assert.equal(v.stdout.trim(), VERSION);
  const h = runCli(['--help']);
  assert.equal(h.code, 0);
  assert.match(h.stdout, /사용법/);
  assert.match(h.stdout, /--format/);
});

test('CLI: --rules lists all 16 rules', () => {
  const r = runCli(['--rules']);
  assert.equal(r.code, 0);
  const ids = r.stdout.split('\n').filter((l) => /^(hangul|kwcag)\//.test(l)).map((l) => l.split(/\s+/)[0]);
  assert.equal(ids.length, 16);
  for (const id of ['hangul/keep-all', 'kwcag/contrast', 'hangul/ai-copy', 'hangul/josa-mismatch']) {
    assert.ok(ids.includes(id), id);
  }
});

test('CLI: bad-sample text → exit 1, all 16 rules violated', () => {
  const r = runCli(['examples/bad-sample', '--no-color']);
  assert.equal(r.code, 1);
  const json = JSON.parse(runCli(['examples/bad-sample', '--format', 'json']).stdout);
  assert.match(r.stdout, new RegExp('hangul-ui-lint v' + VERSION.replace(/\./g, '\\.')));
  assert.match(r.stdout, /한글 UI 점수 0\/100/);
  assert.match(r.stdout, /16룰 중 16개 위반/);
  assert.match(r.stdout, new RegExp(`✖ ${json.summary.errors} errors`));
  assert.match(r.stdout, /kwcag\/contrast/);
  assert.match(r.stdout, /3\.45:1/);
  const rules = new Set(r.stdout.split('\n').map((l) => /^(?:✖|▲|ℹ) ((?:hangul|kwcag)\/[\w-]+)/.exec(l)?.[1]).filter(Boolean));
  assert.equal(rules.size, 16);
});

test('CLI: bad-sample json → valid schema, all rules present, counts consistent', () => {
  const r = runCli(['examples/bad-sample', '--format', 'json']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.tool, 'hangul-ui-lint');
  assert.equal(j.version, VERSION);
  assert.equal(j.summary.total, j.issues.length);
  assert.equal(j.summary.errors + j.summary.warnings + j.summary.infos, j.issues.length);
  assert.equal(j.summary.rulesViolated, 16);
  assert.equal(j.summary.filesScanned, 2);
  assert.ok(j.score >= 0 && j.score <= 100);
  assert.equal(j.score, Math.max(0, 100 - (j.summary.errors * 8 + j.summary.warnings * 3 + j.summary.infos * 1)));
  for (const i of j.issues) {
    assert.ok(['error', 'warn', 'info'].includes(i.severity));
    assert.ok(i.ruleId.startsWith('hangul/') || i.ruleId.startsWith('kwcag/'));
    assert.ok(i.file && !path.isAbsolute(i.file));
    assert.ok(Number.isInteger(i.line) && i.line >= 1);
    assert.ok(Number.isInteger(i.column) && i.column >= 1);
    assert.equal(typeof i.message, 'string');
    assert.equal(i.fingerprint.length, 16);
  }
});

test('CLI: bad-sample sarif → SARIF 2.1.0 structure', () => {
  const json = JSON.parse(runCli(['examples/bad-sample', '--format', 'json']).stdout);
  const r = runCli(['examples/bad-sample', '--format', 'sarif']);
  assert.equal(r.code, 1);
  const s = JSON.parse(r.stdout);
  assert.equal(s.version, '2.1.0');
  assert.match(s.$schema, /sarif-2\.1\.0/);
  assert.equal(s.runs.length, 1);
  const run = s.runs[0];
  assert.equal(run.tool.driver.name, 'hangul-ui-lint');
  assert.equal(run.tool.driver.version, VERSION);
  assert.equal(run.tool.driver.rules.length, 16);
  assert.equal(run.results.length, json.issues.length);
  const ruleIds = new Set(run.tool.driver.rules.map((x) => x.id));
  for (const res of run.results) {
    assert.ok(ruleIds.has(res.ruleId), res.ruleId);
    assert.equal(run.tool.driver.rules[res.ruleIndex].id, res.ruleId);
    assert.ok(['error', 'warning', 'note'].includes(res.level));
    assert.ok(res.message.text.length > 0);
    const loc = res.locations[0].physicalLocation;
    assert.equal(loc.artifactLocation.uri, res.properties && json.issues.find((i) => i.ruleId === res.ruleId && i.line === loc.region.startLine).file);
    assert.ok(loc.region.startLine >= 1 && loc.region.startColumn >= 1);
    assert.match(res.fingerprints['hangulUiLint/v1'], /^[0-9a-f]{16}$/);
  }
  // level mapping check
  const contrast = run.results.find((x) => x.ruleId === 'kwcag/contrast');
  assert.equal(contrast.level, 'error');
  const quotes = run.results.find((x) => x.ruleId === 'hangul/typographic-quotes');
  assert.equal(quotes.level, 'note');
});

test('CLI: good-sample → 0 issues, exit 0 (text, json, sarif)', () => {
  const t = runCli(['examples/good-sample', '--no-color']);
  assert.equal(t.code, 0);
  assert.match(t.stdout, /한글 UI 점수 100\/100/);
  assert.match(t.stdout, /위반 없음/);
  const j = JSON.parse(runCli(['examples/good-sample', '--format', 'json']).stdout);
  assert.equal(j.issues.length, 0);
  assert.equal(j.score, 100);
  const s = JSON.parse(runCli(['examples/good-sample', '--format', 'sarif']).stdout);
  assert.equal(s.runs[0].results.length, 0);
  assert.equal(runCli(['examples/good-sample', '--fail-on', 'info']).code, 0);
});

test('CLI: --fail-on thresholds', () => {
  const dir = makeProject({
    'index.html': '<!doctype html><html lang="ko"><head><style>body { word-break: keep-all; }</style></head><body><p>"신선한 재료"로 만든 빵</p></body></html>',
  });
  try {
    const j = runCli(['.', '--format', 'json'], { cwd: dir });
    const parsed = JSON.parse(j.stdout);
    assert.equal(parsed.summary.errors, 0);
    assert.equal(parsed.summary.warnings, 0);
    assert.equal(parsed.summary.infos, 1);
    assert.equal(runCli(['.', '--fail-on', 'error'], { cwd: dir }).code, 0);
    assert.equal(runCli(['.', '--fail-on', 'warn'], { cwd: dir }).code, 0);
    assert.equal(runCli(['.', '--fail-on', 'info'], { cwd: dir }).code, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: --fail-on none / error / warn on bad sample', () => {
  assert.equal(runCli(['examples/bad-sample', '--fail-on', 'none', '--format', 'json']).code, 0);
  assert.equal(runCli(['examples/bad-sample', '--fail-on', 'error', '--format', 'json']).code, 1);
  assert.equal(runCli(['examples/bad-sample', '--fail-on', 'warn', '--format', 'json']).code, 1);
});

test('CLI: missing target and unknown options → exit 2', () => {
  const missing = runCli(['does-not-exist-xyz', '--format', 'json']);
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /Path not found/);
  const unknown = runCli(['--bogus-flag']);
  assert.equal(unknown.code, 2);
  const badFormat = runCli(['examples/good-sample', '--format', 'xml']);
  assert.equal(badFormat.code, 2);
  const badFail = runCli(['examples/good-sample', '--fail-on', 'nope']);
  assert.equal(badFail.code, 2);
});

test('CLI: --init creates config + workflow, is idempotent, --force overwrites', () => {
  const dir = makeProject({});
  try {
    const first = runCli(['--init'], { cwd: dir });
    assert.equal(first.code, 0);
    const rcPath = path.join(dir, '.hangul-lintrc.json');
    const wfPath = path.join(dir, '.github', 'workflows', 'hangul-ui-lint.yml');
    assert.ok(fs.existsSync(rcPath));
    assert.ok(fs.existsSync(wfPath));
    const rc = JSON.parse(fs.readFileSync(rcPath, 'utf8'));
    assert.deepEqual(rc.extends, ['hangul-ui-lint/recommended']);
    assert.equal(rc.rules['kwcag/contrast'], 'error');
    assert.match(fs.readFileSync(wfPath, 'utf8'), /zciop\/hangul-ui-lint@v1/);
    assert.match(fs.readFileSync(wfPath, 'utf8'), /upload-sarif@v4/);

    const second = runCli(['--init'], { cwd: dir });
    assert.equal(second.code, 0);
    assert.match(second.stdout, /이미 있음/);

    fs.writeFileSync(rcPath, '{"rules":{}}');
    assert.equal(runCli(['--init', '--force'], { cwd: dir }).code, 0);
    assert.ok(JSON.parse(fs.readFileSync(rcPath, 'utf8')).extends);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: --write-baseline records existing issues; --baseline filters them and fails only on new ones', () => {
  const dir = makeProject({
    'index.html': '<!doctype html><html lang="ko"><head><style>body { word-break: keep-all; } .tiny { font-size: 11px; }</style></head><body><p class="tiny">작은 글씨 안내</p></body></html>',
  });
  try {
    const before = JSON.parse(runCli(['.', '--format', 'json'], { cwd: dir }).stdout);
    assert.equal(before.issues.length, 1);
    assert.equal(before.issues[0].ruleId, 'hangul/min-font-size');

    const wb = runCli(['.', '--write-baseline'], { cwd: dir });
    assert.equal(wb.code, 0);
    assert.match(wb.stdout, /baseline에 기록/);
    const blPath = path.join(dir, '.hangul-baseline.json');
    assert.ok(fs.existsSync(blPath));
    const bl = JSON.parse(fs.readFileSync(blPath, 'utf8'));
    assert.equal(bl.version, 1);
    assert.equal(Object.keys(bl.findings).length, 1);

    const after = runCli(['.', '--format', 'json', '--baseline', '.hangul-baseline.json'], { cwd: dir });
    assert.equal(after.code, 0);
    const j = JSON.parse(after.stdout);
    assert.equal(j.issues.length, 0);
    assert.equal(j.baselined, 1);

    // introduce a new violation → only the new one fails
    fs.appendFileSync(path.join(dir, 'index.html'), '\n<p style="letter-spacing: 0.09em">새 문장이에요</p>\n');
    const again = runCli(['.', '--format', 'json', '--baseline', '.hangul-baseline.json', '--fail-on', 'warn'], { cwd: dir });
    assert.equal(again.code, 1);
    const j2 = JSON.parse(again.stdout);
    assert.equal(j2.issues.length, 1);
    assert.equal(j2.issues[0].ruleId, 'hangul/letter-spacing');
    assert.equal(j2.baselined, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: .hangul-lintrc.json in cwd is picked up (rules off, ignore globs)', () => {
  const dir = makeProject({
    '.hangul-lintrc.json': JSON.stringify({
      rules: { 'hangul/keep-all': 'off', 'hangul/ai-copy': 'off', 'hangul/typographic-quotes': 'off', 'hangul/spacing-consistency': 'off' },
      ignore: ['**/skip/**'],
    }),
    'a.html': '<!doctype html><html lang="ko"><head><style>.x { word-break: normal; }</style></head><body><p>당신의 취향을 확인해보세요 3 개 3개</p></body></html>',
    'skip/b.html': '<!doctype html><html><head><style>.x { word-break: normal; }</style></head><body><p>한글 문단이 아주 길게 들어 있습니다 정말로 길어요</p></body></html>',
  });
  try {
    const r = runCli(['.', '--format', 'json'], { cwd: dir });
    const j = JSON.parse(r.stdout);
    assert.equal(j.summary.filesScanned, 1);
    assert.equal(j.issues.filter((i) => i.ruleId === 'hangul/keep-all').length, 0);
    assert.equal(j.issues.filter((i) => i.ruleId === 'hangul/ai-copy').length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: --config explicit path, --output writes file, json output stays pure JSON', () => {
  const dir = makeProject({
    'custom.json': JSON.stringify({ rules: { 'hangul/keep-all': 'error', 'hangul/line-height': 'off' } }),
  });
  try {
    const out = path.join(dir, 'out', 'report.sarif');
    const r = runCli(['examples/bad-sample', '--format', 'sarif', '--output', out, '--config', path.join(ROOT, 'nonexistent.json')], { cwd: ROOT });
    assert.equal(r.code, 2); // missing config → usage error

    const r2 = runCli(['examples/bad-sample', '--format', 'sarif', '--output', out], { cwd: ROOT });
    assert.equal(r2.code, 1);
    assert.equal(r2.stdout, '');
    assert.ok(fs.existsSync(out));
    const sarif = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(sarif.version, '2.1.0');

    const r3 = runCli([path.join(ROOT, 'examples/good-sample'), '--format', 'json', '--config', path.join(dir, 'custom.json')], { cwd: dir });
    assert.equal(r3.code, 0);
    assert.equal(JSON.parse(r3.stdout).issues.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
