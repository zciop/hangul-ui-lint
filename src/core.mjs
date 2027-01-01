// core.mjs — orchestrates scanning, rule execution, ignore directives, baseline and scoring.

import fs from 'node:fs';
import path from 'node:path';
import { collectFiles, buildProject } from './scanner.mjs';
import { RULES, RULE_MAP } from './rules/index.mjs';
import { RENDER_RULE_MAP } from './render/render-rules.mjs';
import {
  resolveConfig, normalizeSeverity, loadConfigFile, findConfigFile, BASELINE_FILENAME,
} from './config.mjs';
import { attachFingerprints, applyBaseline } from './baseline.mjs';

export const VERSION = '0.2.0';

export function computeScore(counts) {
  const raw = 100 - (counts.errors * 8 + counts.warnings * 3 + counts.infos * 1);
  return Math.max(0, Math.min(100, raw));
}

function ruleMatches(ruleList, ruleId) {
  if (!ruleList || ruleList === '*') return true;
  if (ruleList.has('*')) return true;
  const short = ruleId.includes('/') ? ruleId.split('/')[1] : ruleId;
  for (const r of ruleList) {
    if (r === ruleId || r === short) return true;
  }
  return false;
}

/** Collect inline ignore directives: next-line comments + data-rule-ignore element ranges. */
export function buildIgnoreIndex(project) {
  const nextLine = new Map(); // file -> [{ line, rules }]
  const ranges = new Map(); // file -> [{ startLine, endLine, rules }]
  const addNext = (file, line, rulesText) => {
    const rules = parseRuleList(rulesText);
    if (!nextLine.has(file)) nextLine.set(file, []);
    nextLine.get(file).push({ line, rules });
  };
  const addRange = (file, startLine, endLine, rulesText) => {
    const rules = parseRuleList(rulesText);
    if (!ranges.has(file)) ranges.set(file, []);
    ranges.get(file).push({ startLine, endLine, rules });
  };

  for (const file of project.files) {
    const content = file.content;
    const htmlRe = /<!--\s*hangul-ui-lint-disable-next-line(?:\s+([^\n>]*?))?\s*-->/g;
    const cssRe = /\/\*\s*hangul-ui-lint-disable-next-line(?:\s+([^*]*?))?\s*\*\//g;
    for (const re of [htmlRe, cssRe]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(content)) !== null) {
        const endLine = file.lineMap.pos(m.index + m[0].length).line;
        addNext(file.rel, endLine + 1, (m[1] || '').trim());
      }
    }
  }

  for (const doc of project.markupDocs) {
    const file = project.files.find((f) => f.rel === doc.file);
    for (const el of doc.elements) {
      if (!Object.prototype.hasOwnProperty.call(el.attrs, 'data-rule-ignore')) continue;
      const startLine = el.line;
      const endLine = el.endOffset !== null && file ? file.lineMap.pos(el.endOffset).line : startLine;
      addRange(doc.file, startLine, endLine, (el.attrs['data-rule-ignore'] || '').trim());
    }
  }
  return { nextLine, ranges };
}

function parseRuleList(text) {
  if (!text) return new Set(['*']);
  const parts = String(text).split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0 || parts.includes('*') || parts.includes('all')) return new Set(['*']);
  return new Set(parts);
}

function isIgnored(issue, index) {
  const nl = index.nextLine.get(issue.file) || [];
  for (const entry of nl) {
    if (entry.line === issue.line && ruleMatches(entry.rules, issue.ruleId)) return true;
  }
  const rs = index.ranges.get(issue.file) || [];
  for (const r of rs) {
    if (issue.line >= r.startLine && issue.line <= r.endLine && ruleMatches(r.rules, issue.ruleId)) return true;
  }
  return false;
}

function compareIssues(a, b) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  if (a.line !== b.line) return a.line - b.line;
  if (a.column !== b.column) return a.column - b.column;
  return a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0;
}

/**
 * Lint a target path (file or directory).
 * @param {string} target
 * @param {object} opts { cwd, config, configPath, baselinePath, skipBaseline }
 */
export function lintTarget(target, opts = {}) {
  const cwd = opts.cwd || process.cwd();
  let cfg = opts.config || null;
  if (!cfg) {
    if (opts.configPath) {
      cfg = loadConfigFile(path.resolve(cwd, opts.configPath));
    } else {
      const found = findConfigFile(cwd);
      cfg = found ? loadConfigFile(found) : resolveConfig({});
    }
  }

  const entries = collectFiles(target, { cwd, ignore: cfg.ignore });
  const project = buildProject(entries);

  // effective rule settings
  const settings = new Map();
  for (const rule of RULES) {
    const override = cfg.rules[rule.id];
    const severity = normalizeSeverity(override ? override.severity : rule.defaultSeverity, rule.defaultSeverity);
    settings.set(rule.id, { severity, options: override?.options || {} });
  }
  const unknownRules = Object.keys(cfg.rules).filter((id) => !RULE_MAP.has(id) && !RENDER_RULE_MAP.has(id));

  const rawFindings = [];
  let rulesEnabled = 0;
  for (const rule of RULES) {
    const setting = settings.get(rule.id);
    if (setting.severity === 'off') continue;
    rulesEnabled += 1;
    let found = [];
    try {
      found = rule.run({ project, options: setting.options, severity: setting.severity }) || [];
    } catch (e) {
      throw new Error(`Rule ${rule.id} failed: ${e.stack || e.message}`);
    }
    for (const f of found) {
      if (!f || typeof f.message !== 'string') continue;
      const sev = f.severity ? normalizeSeverity(f.severity, setting.severity) : setting.severity;
      rawFindings.push({
        ruleId: rule.id,
        severity: sev === 'off' ? setting.severity : sev,
        file: f.file,
        line: f.line ?? 1,
        column: f.column ?? 1,
        message: f.message,
        snippet: f.snippet ?? '',
        suggestion: f.suggestion ?? '',
        data: f.data,
      });
    }
  }

  // dedupe identical (rule, file, line, column, message)
  const seen = new Set();
  let deduped = [];
  for (const f of rawFindings) {
    const key = `${f.ruleId}|${f.file}|${f.line}|${f.column}|${f.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(f);
  }

  const ignoreIndex = buildIgnoreIndex(project);
  let issues = deduped.filter((f) => !isIgnored(f, ignoreIndex));
  issues.sort(compareIssues);

  const contentByFile = new Map(project.files.map((f) => [f.rel, f.content]));
  attachFingerprints(issues, contentByFile);

  // baseline
  let baselined = 0;
  const baselinePath = opts.baselinePath
    ? path.resolve(cwd, opts.baselinePath)
    : cfg.baseline
      ? path.resolve(cwd, cfg.baseline)
      : null;
  if (!opts.skipBaseline && baselinePath && fs.existsSync(baselinePath)) {
    try {
      const baselineObj = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
      const res = applyBaseline(issues, baselineObj);
      issues = res.kept;
      baselined = res.baselined;
    } catch (e) {
      const err = new Error(`Invalid baseline file (${baselinePath}): ${e.message}`);
      err.code = 'INVALID_BASELINE';
      throw err;
    }
  }

  const counts = { errors: 0, warnings: 0, infos: 0 };
  const violated = new Set();
  for (const i of issues) {
    if (i.severity === 'error') counts.errors++;
    else if (i.severity === 'warn') counts.warnings++;
    else counts.infos++;
    violated.add(i.ruleId);
  }
  const summary = {
    filesScanned: project.files.length,
    rulesEnabled,
    rulesViolated: violated.size,
    errors: counts.errors,
    warnings: counts.warnings,
    infos: counts.infos,
    total: issues.length,
  };
  const score = computeScore(counts);

  return {
    issues,
    summary,
    score,
    baselined,
    unknownRules,
    baselinePath,
    project,
    contentByFile,
    settings,
  };
}

/** All rule metadata (for --rules / docs / SARIF). */
export function getRuleMetadata() {
  return RULES.map((r) => ({
    id: r.id,
    defaultSeverity: r.defaultSeverity,
    description: r.description,
    docs: r.docs,
  }));
}

export { BASELINE_FILENAME };
