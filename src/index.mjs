#!/usr/bin/env node
// index.mjs — hangul-ui-lint CLI entry.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  VERSION, lintTarget, computeScore, getRuleMetadata,
} from './core.mjs';
import { resolveConfig, loadConfigFile, findConfigFile, normalizeSeverity, BASELINE_FILENAME } from './config.mjs';
import { formatText, formatJson } from './reporters.mjs';
import { toSarif } from './sarif.mjs';
import { attachFingerprints, buildBaselineObject, applyBaseline } from './baseline.mjs';
import { runInit } from './init.mjs';
import { RULES } from './rules/index.mjs';
import { runRenderLint, parseViewports, RENDER_RULES } from './render/index.mjs';

const HELP = `hangul-ui-lint v${VERSION} — 한국어 UI 조판 · KWCAG 2.2 대비 · AI 번역투 카피 린터

사용법 / Usage
  hangul-ui-lint <file|dir> [options]

옵션 / Options
  --format <text|json|sarif>   출력 형식 (기본: text)
  --output <file>              결과를 파일로 저장
  --fail-on <error|warn|info|none>  실패(exit 1) 기준 (기본: error)
  --config <path>              .hangul-lintrc.json 경로 지정
  --baseline <path>            기존 위반 baseline 파일 (기본: rc의 baseline)
  --write-baseline             현재 위반을 baseline 파일에 기록하고 exit 0
  --init                       .hangul-lintrc.json + GitHub Actions 워크플로 생성
  --force                      --init 시 기존 파일 덮어쓰기
  --render                     Pro 렌더 룰셋(8룰) — 실제 Chromium으로 렌더해 단어 중간 줄바꿈·390px 넘침·외톨이 줄·실렌더 대비를 검사 (Playwright 필요)
  --render-url <file|url>      --render 대상 (기본: 대상 폴더에서 첫 .html)
  --render-viewports <list>    렌더 뷰포트 (기본: 1280x900,390x844)
  --render-screenshot <dir>    뷰포트별 PNG 저장
  --render-rules               렌더 룰 8개 목록 출력
  --rules                      룰 목록 출력
  --no-color                   색상 비활성화 (NO_COLOR 환경변수도 지원)
  -v, --version                버전 출력
  -h, --help                   도움말

예시 / Examples
  npx hangul-ui-lint ./src
  npx hangul-ui-lint ./dist --format json --fail-on warn
  npx hangul-ui-lint . --format sarif --output hangul-ui.sarif
  npx hangul-ui-lint --init
`;

function parseArgs(argv) {
  const args = {
    targets: [], format: 'text', output: null, failOn: 'error', config: null, baseline: null,
    writeBaseline: false, init: false, force: false, rules: false, color: null,
    version: false, help: false,
    render: false, renderUrl: null, renderViewports: null, renderScreenshot: null, renderRules: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.startsWith('--') && a.includes('=');
    const key = eq ? a.slice(0, a.indexOf('=')) : a;
    const inlineVal = eq ? a.slice(a.indexOf('=') + 1) : null;
    const takeValue = () => {
      if (inlineVal !== null) return inlineVal;
      const v = argv[++i];
      if (v === undefined) throw Object.assign(new Error(`Missing value for ${key}`), { code: 'USAGE' });
      return v;
    };
    switch (key) {
      case '--format': args.format = takeValue().toLowerCase(); break;
      case '--output': args.output = takeValue(); break;
      case '--fail-on': args.failOn = takeValue().toLowerCase(); break;
      case '--config': args.config = takeValue(); break;
      case '--baseline': args.baseline = takeValue(); break;
      case '--write-baseline': args.writeBaseline = true; break;
      case '--render': args.render = true; break;
      case '--render-url': args.renderUrl = takeValue(); break;
      case '--render-viewports': args.renderViewports = takeValue(); break;
      case '--render-screenshot': args.renderScreenshot = takeValue(); break;
      case '--render-rules': args.renderRules = true; break;
      case '--init': args.init = true; break;
      case '--force': args.force = true; break;
      case '--rules': args.rules = true; break;
      case '--no-color': args.color = false; break;
      case '-v': case '--version': args.version = true; break;
      case '-h': case '--help': args.help = true; break;
      default:
        if (key.startsWith('-')) throw Object.assign(new Error(`Unknown option: ${key}`), { code: 'USAGE' });
        args.targets.push(a);
    }
  }
  return args;
}

function failUsage(message) {
  process.stderr.write(`hangul-ui-lint: ${message}\n`);
  process.stderr.write('도움말: hangul-ui-lint --help\n');
  process.exitCode = 2;
}

function printRules() {
  const rows = getRuleMetadata();
  process.stdout.write(`hangul-ui-lint v${VERSION} — ${rows.length} rules\n\n`);
  for (const r of rows) {
    process.stdout.write(`${r.id.padEnd(26)} ${r.defaultSeverity.padEnd(6)} ${r.description}\n`);
  }
}

function main() {
  return mainAsync().catch((e) => {
    process.stderr.write(`hangul-ui-lint: ${e && e.message ? e.message : e}\n`);
    process.exitCode = 2;
  });
}

async function mainAsync() {  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    failUsage(e.message);
    return;
  }

  if (args.help) { process.stdout.write(HELP); return; }
  if (args.version) { process.stdout.write(`${VERSION}\n`); return; }
  if (args.rules) { printRules(); return; }
  if (args.renderRules) { printRenderRules(); return; }

  const cwd = process.cwd();

  if (args.init) {
    const res = runInit({ cwd, force: args.force });
    process.stdout.write('hangul-ui-lint --init\n');
    for (const f of res.created) process.stdout.write(`  ✔ 생성: ${f}\n`);
    for (const f of res.skipped) process.stdout.write(`  · 이미 있음(유지): ${f}  (--force 로 덮어쓰기)\n`);
    process.stdout.write('\n다음: npx hangul-ui-lint .\n');
    return;
  }

  if (!['text', 'json', 'sarif'].includes(args.format)) {
    failUsage(`지원하지 않는 --format: ${args.format} (text|json|sarif)`);
    return;
  }
  if (!['error', 'warn', 'info', 'none'].includes(args.failOn)) {
    failUsage(`지원하지 않는 --fail-on: ${args.failOn} (error|warn|info|none)`);
    return;
  }

  // resolve config once
  let cfg;
  try {
    if (args.config) cfg = loadConfigFile(path.resolve(cwd, args.config));
    else {
      const found = findConfigFile(cwd);
      cfg = found ? loadConfigFile(found) : resolveConfig({});
    }
  } catch (e) {
    process.stderr.write(`hangul-ui-lint: ${e.message}\n`);
    process.exitCode = 2;
    return;
  }

  const targets = args.targets.length ? args.targets : ['.'];
  const baselinePath = args.baseline
    ? path.resolve(cwd, args.baseline)
    : cfg.baseline
      ? path.resolve(cwd, cfg.baseline)
      : path.resolve(cwd, BASELINE_FILENAME);

  let merged;
  try {
    const results = targets.map((t) => lintTarget(t, {
      cwd,
      config: cfg,
      skipBaseline: args.writeBaseline,
      baselinePath: args.baseline || cfg.baseline ? baselinePath : null,
    }));
    merged = mergeResults(results);
  } catch (e) {
    process.stderr.write(`hangul-ui-lint: ${e.message}\n`);
    process.exitCode = 2;
    return;
  }

  if (args.writeBaseline) {
    const contentByFile = new Map();
    for (const r of merged.rawResults) {
      for (const [k, v] of r.contentByFile) contentByFile.set(k, v);
    }
    attachFingerprints(merged.issues, contentByFile);
    const obj = buildBaselineObject(merged.issues, { version: VERSION });
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
    process.stdout.write(`기존 위반 ${merged.issues.length}건을 baseline에 기록했습니다: ${path.relative(cwd, baselinePath) || baselinePath}\n`);
    process.exitCode = 0;
    return;
  }

  // colors
  let color = args.color;
  if (color === null) {
    color = Boolean(process.stdout.isTTY) && !('NO_COLOR' in process.env);
  }

  // ---------------------------------------------------------------- --render (Pro 렌더 룰셋)
  let renderRes = null;
  if (args.render) {
    const renderTarget = args.renderUrl || findFirstHtml(targets, cwd);
    if (!renderTarget) {
      process.stderr.write('hangul-ui-lint: --render 대상 HTML을 찾지 못했습니다. --render-url <file|url> 로 지정해 주세요.\n');
      process.exitCode = 2;
      return;
    }
    let viewports;
    try { viewports = parseViewports(args.renderViewports); } catch (e) { failUsage(e.message); return; }
    try {
      renderRes = await runRenderLint({
        target: renderTarget,
        viewports,
        rules: renderRuleSettings(cfg),
        screenshotDir: args.renderScreenshot ? path.resolve(cwd, args.renderScreenshot) : null,
      });
    } catch (e) {
      process.stderr.write(`hangul-ui-lint: --render 실패 — ${e.message}\n`);
      process.exitCode = 2;
      return;
    }
    // 렌더 finding 을 공통 결과에 합친다(SARIF·JSON·exit code 에 반영)
    for (const f of renderRes.findings) merged.issues.push(f);
    merged.summary.errors += renderRes.counts.errors;
    merged.summary.warnings += renderRes.counts.warnings;
    merged.summary.infos += renderRes.counts.infos;
    merged.summary.total += renderRes.findings.length;
    merged.score = computeScore({ errors: merged.summary.errors, warnings: merged.summary.warnings, infos: merged.summary.infos });
    merged.rulesEnabled += renderRes.summary.rulesEnabled;
    merged.render = renderRes;
  }

  let output;
  if (args.format === 'text') {
    output = formatText(merged, { color, version: VERSION });
    if (renderRes) output += formatRenderText(renderRes, { color });
  } else if (args.format === 'json') {
    const obj = JSON.parse(formatJson(merged, { version: VERSION }));
    if (renderRes) obj.render = renderRes;
    output = JSON.stringify(obj, null, 2) + '\n';
  } else {
    const sarifRules = renderRes ? [...RULES, ...RENDER_RULES] : RULES;
    const sarif = toSarif(merged, { rules: sarifRules, version: VERSION });
    output = JSON.stringify(sarif, null, 2) + '\n';
  }

  if (args.output) {
    const outPath = path.resolve(cwd, args.output);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, output, 'utf8');
    if (args.format === 'text') process.stdout.write(output);
  } else {
    process.stdout.write(output);
  }

  const s = merged.summary;
  let failed = false;
  switch (args.failOn) {
    case 'error': failed = s.errors > 0; break;
    case 'warn': failed = s.errors + s.warnings > 0; break;
    case 'info': failed = s.total > 0; break;
    case 'none': failed = false; break;
    default: failed = false;
  }
  process.exitCode = failed ? 1 : 0;
}

/** 대상에서 첫 HTML 파일 찾기: 파일이면 그대로, 폴더면 index.html → 하위 첫 *.html */
function findFirstHtml(targets, cwd) {
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    const index = entries.find((e) => e.isFile() && /^index\.html?$/i.test(e.name));
    if (index) return path.join(dir, index.name);
    const any = entries.find((e) => e.isFile() && /\.html?$/i.test(e.name));
    if (any) return path.join(dir, any.name);
    if (depth <= 0) return null;
    for (const e of entries) {
      if (!e.isDirectory() || e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const hit = walk(path.join(dir, e.name), depth - 1);
      if (hit) return hit;
    }
    return null;
  };
  for (const t of targets || []) {
    const abs = path.resolve(cwd, t);
    if (fs.existsSync(abs)) {
      const st = fs.statSync(abs);
      if (st.isFile() && /\.html?$/i.test(abs)) return abs;
      if (st.isDirectory()) {
        const hit = walk(abs, 1);
        if (hit) return hit;
      }
    }
  }
  return null;
}

/** .hangul-lintrc.json 의 render/* 설정만 뽑아 runRenderRules 에 넘긴다. */
function renderRuleSettings(cfg) {
  const out = {};
  for (const [id, setting] of Object.entries((cfg && cfg.rules) || {})) {
    if (!id.startsWith('render/')) continue;
    out[id] = setting && setting.severity
      ? Object.assign({ severity: setting.severity }, setting.options || {})
      : setting;
  }
  return out;
}

function printRenderRules() {
  process.stdout.write(`hangul-ui-lint v${VERSION} — render rules (Pro, --render)\n\n`);
  for (const r of RENDER_RULES) {
    process.stdout.write(`${r.id.padEnd(26)} ${r.defaultSeverity.padEnd(6)} ${r.description}\n`);
  }
}

function formatRenderText(renderRes, { color = false } = {}) {
  const G = { error: '✖', warn: '▲', info: 'ℹ' };
  const lines = [''];
  lines.push(`렌더 룰 (--render · ${renderRes.viewports.length}뷰포트: ${renderRes.viewports.map((v) => `${v.label} ${v.score}점`).join(' · ')})`);
  if (!renderRes.findings.length) {
    lines.push('  ✔ 렌더 위반 없음');
  }
  for (const f of renderRes.findings) {
    lines.push(`  ${G[f.severity]} ${f.ruleId.padEnd(24)} ${f.message}`);
    if (f.selector) lines.push(`      @ ${f.selector}`);
    if (f.suggestion) lines.push(`      → ${f.suggestion}`);
  }
  return lines.join('\n') + '\n';
}

function mergeResults(results) {
  const issues = [];
  let filesScanned = 0;
  let rulesEnabled = 0;
  let baselined = 0;
  const violated = new Set();
  const unknown = new Set();
  for (const r of results) {
    issues.push(...r.issues);
    filesScanned += r.summary.filesScanned;
    rulesEnabled = Math.max(rulesEnabled, r.summary.rulesEnabled);
    baselined += r.baselined || 0;
    for (const i of r.issues) violated.add(i.ruleId);
    for (const u of r.unknownRules || []) unknown.add(u);
  }
  issues.sort((a, b) => (a.file !== b.file ? (a.file < b.file ? -1 : 1) : a.line - b.line || a.column - b.column || (a.ruleId < b.ruleId ? -1 : 1)));
  const counts = { errors: 0, warnings: 0, infos: 0 };
  for (const i of issues) {
    if (i.severity === 'error') counts.errors++;
    else if (i.severity === 'warn') counts.warnings++;
    else counts.infos++;
  }
  return {
    issues,
    summary: {
      filesScanned, rulesEnabled, rulesViolated: violated.size,
      errors: counts.errors, warnings: counts.warnings, infos: counts.infos, total: issues.length,
    },
    score: computeScore(counts),
    baselined,
    unknownRules: [...unknown],
    rawResults: results,
  };
}

main();
