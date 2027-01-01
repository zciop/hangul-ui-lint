// index.mjs — `--render` 실행기: 실제 Chromium으로 페이지를 열어 렌더 측정 → 렌더 룰 8개 적용.
//
// 의존성: playwright(또는 playwright-core) 를 **선택** 의존으로만 쓴다.
//   npm i -D playwright   (브라우저 자동 설치)
//   또는 이미 설치된 Chromium 을 HANGUL_RENDER_CHROMIUM=/path/to/chrome 로 지정.
// 정적 린터 경로는 그대로 의존성 0으로 돌아간다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { runRenderRules, RENDER_RULES } from './render-rules.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROBE_PATH = path.join(HERE, 'probe.browser.js');
export const DEFAULT_VIEWPORTS = [{ width: 1280, height: 900, label: '1280px' }, { width: 390, height: 844, label: '390px-mobile' }];

export function parseViewports(input) {
  if (!input) return DEFAULT_VIEWPORTS;
  const list = (Array.isArray(input) ? input : String(input).split(/[,\s]+/)).filter(Boolean).map((item) => {
    const m = /^(\d{2,5})x(\d{2,5})$/i.exec(String(item).trim());
    if (!m) throw Object.assign(new Error(`뷰포트 형식이 올바르지 않습니다: ${item} (예: 390x844)`), { code: 'USAGE' });
    const width = Number(m[1]);
    const height = Number(m[2]);
    return { width, height, label: width <= 480 ? `${width}px-mobile` : `${width}px` };
  });
  return list.length ? list : DEFAULT_VIEWPORTS;
}

async function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core']) {
    try {
      const mod = await import(name);
      if (mod && mod.chromium) return { mod, name };
    } catch (e) { /* 다음 후보 */ }
  }
  // 전역 설치·별도 폴더에 있는 playwright 를 쓰고 싶을 때: HANGUL_RENDER_RESOLVE=/path/to/node_modules
  const extra = process.env.HANGUL_RENDER_RESOLVE;
  if (extra) {
    try {
      const require = createRequire(path.join(path.resolve(extra), 'noop.cjs'));
      for (const name of ['playwright', 'playwright-core']) {
        try {
          const mod = require(name);
          if (mod && mod.chromium) return { mod, name: name + ' (' + path.resolve(extra) + ')' };
        } catch (e) { /* 다음 후보 */ }
      }
    } catch (e) { /* 무시 */ }
  }
  throw Object.assign(new Error(
    '--render 는 Playwright 가 필요합니다. `npm i -D playwright` 후 다시 실행하거나, '
    + '이미 설치된 Chromium 경로를 HANGUL_RENDER_CHROMIUM 로, playwright 모듈 경로를 '
    + 'HANGUL_RENDER_RESOLVE(예: /path/to/node_modules) 로 지정해 주세요.'
  ), { code: 'NO_PLAYWRIGHT' });
}

function resolveTarget(target) {
  const t = String(target || '').trim();
  if (!t) throw Object.assign(new Error('--render 에는 HTML 파일 또는 URL이 필요합니다 (--render-url)'), { code: 'USAGE' });
  if (/^https?:\/\//i.test(t) || /^file:\/\//i.test(t)) return t;
  const abs = path.resolve(process.cwd(), t);
  if (!fs.existsSync(abs)) throw Object.assign(new Error(`렌더 대상 파일을 찾을 수 없습니다: ${abs}`), { code: 'USAGE' });
  return pathToFileURL(abs).href;
}

/**
 * 페이지를 실제로 렌더해서 렌더 룰을 돌린다.
 * @param {object} opts
 * @param {string} opts.target 파일 경로 또는 URL
 * @param {Array|string} [opts.viewports] [{width,height}] 또는 '390x844'
 * @param {object} [opts.rules] 렌더 규칙 설정
 * @param {string} [opts.screenshotDir] 뷰포트별 PNG 저장 폴더
 * @param {number} [opts.waitMs] load 후 추가 대기(웹폰트 등)
 * @param {string} [opts.executablePath] Chromium 경로 (기본: env HANGUL_RENDER_CHROMIUM)
 */
export async function runRenderLint(opts = {}) {
  const targetUrl = resolveTarget(opts.target);
  const viewports = Array.isArray(opts.viewports) ? opts.viewports : parseViewports(opts.viewports);
  const waitMs = opts.waitMs != null ? opts.waitMs : 350;
  const executablePath = opts.executablePath || process.env.HANGUL_RENDER_CHROMIUM || undefined;
  const { mod, name } = await loadPlaywright();
  const chromium = mod.chromium;

  const launchOpts = { headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] };
  if (executablePath) launchOpts.executablePath = executablePath;
  const browser = await chromium.launch(launchOpts);
  const probeSource = fs.readFileSync(PROBE_PATH, 'utf8');
  const perViewport = [];
  const shots = [];

  try {
    for (const vp of viewports) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        locale: 'ko-KR',
        deviceScaleFactor: 1,
      });
      const page = await ctx.newPage();
      const consoleErrors = [];
      page.on('pageerror', (e) => consoleErrors.push(String(e && e.message || e)));
      await page.goto(targetUrl, { waitUntil: 'load', timeout: opts.timeoutMs || 30000 });
      if (waitMs > 0) await page.waitForTimeout(waitMs);
      await page.addScriptTag({ content: probeSource });
      const measurement = await page.evaluate((o) => window.__hangulRenderProbe.measure(o), {
        maxBlocks: opts.maxBlocks || 400,
        maxChars: opts.maxChars || 1500,
      });
      if (opts.screenshotDir) {
        fs.mkdirSync(opts.screenshotDir, { recursive: true });
        const file = path.join(opts.screenshotDir, `render-${vp.label}.png`);
        await page.screenshot({ path: file, fullPage: true });
        shots.push({ viewport: vp.label, path: file });
      }
      const result = runRenderRules(measurement, { rules: opts.rules, file: targetUrl });
      perViewport.push({ viewport: vp, result, consoleErrors });
      await ctx.close();
    }
  } finally {
    await browser.close();
  }

  // 뷰포트 결과 병합 — 같은 룰·같은 DOM 경로·같은 문구는 한 번만, 문구에 뷰포트를 붙인다.
  const findings = [];
  const seen = new Set();
  const counts = { errors: 0, warnings: 0, infos: 0 };
  for (const entry of perViewport) {
    const label = entry.viewport.label || `${entry.viewport.width}px`;
    for (const f of entry.result.findings) {
      const base = `${f.ruleId}|${f.domPath}|${f.message}`;
      const key = `${base}|${label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const out = Object.assign({}, f, {
        message: `[${label}] ${f.message}`,
        viewport: label,
        selector: f.domPath,
      });
      findings.push(out);
      if (out.severity === 'error') counts.errors++;
      else if (out.severity === 'warn') counts.warnings++;
      else counts.infos++;
    }
  }
  const score = Math.max(0, Math.min(100, 100 - (counts.errors * 8 + counts.warnings * 3 + counts.infos * 1)));
  const rules = {};
  for (const rule of RENDER_RULES) {
    const rows = perViewport.map((v) => (v.result.rules || []).find((r) => r.id === rule.id)).filter(Boolean);
    rules[rule.id] = {
      status: rows.some((r) => r.status === 'fail') ? 'fail' : rows.length ? 'pass' : 'skipped',
      issues: findings.filter((f) => f.ruleId === rule.id).length,
      severity: (rows[0] && rows[0].severity) || rule.defaultSeverity,
    };
  }

  return {
    tool: 'hangul-ui-lint',
    mode: 'render',
    engine: name,
    target: targetUrl,
    generatedAt: new Date().toISOString(),
    viewports: perViewport.map((v) => ({
      label: v.viewport.label, width: v.viewport.width, height: v.viewport.height,
      score: v.result.score, counts: v.result.counts, blocks: v.result.summary.blocks,
      targets: v.result.summary.targets, consoleErrors: v.consoleErrors,
    })),
    findings,
    counts,
    score,
    rules,
    screenshots: shots,
    summary: {
      rulesEnabled: RENDER_RULES.length,
      rulesViolated: new Set(findings.map((f) => f.ruleId)).size,
      total: findings.length,
      viewportCount: perViewport.length,
    },
  };
}

export { RENDER_RULES };
export { runRenderRules };
