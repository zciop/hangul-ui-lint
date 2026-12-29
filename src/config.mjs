// config.mjs — .hangul-lintrc.json loading and resolution.

import fs from 'node:fs';
import path from 'node:path';

export const SEVERITIES = ['error', 'warn', 'info'];
export const CONFIG_FILENAME = '.hangul-lintrc.json';
export const BASELINE_FILENAME = '.hangul-baseline.json';

const SEVERITY_ALIASES = {
  error: 'error', err: 'error', 2: 'error',
  warn: 'warn', warning: 'warn', 1: 'warn',
  info: 'info', note: 'info', suggestion: 'info',
  off: 'off', none: 'off', 0: 'off',
};

export function normalizeSeverity(value, fallback = 'warn') {
  if (value === undefined || value === null) return fallback;
  const key = String(value).toLowerCase();
  return SEVERITY_ALIASES[key] ?? fallback;
}

/** Remove // and /* *\/ comments plus trailing commas (lenient JSONC). */
export function parseJsonc(text) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < text.length) {
    const c = text[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += text[i + 1] ?? ''; i += 2; continue; }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (c === '"') { quote = c; out += c; i++; continue; }
    if (c === '/' && text[i + 1] === '/') {
      const k = text.indexOf('\n', i);
      i = k === -1 ? text.length : k;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const k = text.indexOf('*/', i + 2);
      i = k === -1 ? text.length : k + 2;
      continue;
    }
    out += c;
    i++;
  }
  out = out.replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(out);
}

/** Turn a raw rc object into { rules: Map-ish, ignore[], baseline }. */
export function resolveConfig(raw = {}) {
  const rules = {};
  const rawRules = raw.rules && typeof raw.rules === 'object' ? raw.rules : {};
  for (const [id, setting] of Object.entries(rawRules)) {
    if (typeof setting === 'string' || typeof setting === 'number') {
      rules[id] = { severity: normalizeSeverity(setting), options: {} };
    } else if (Array.isArray(setting)) {
      const [sev, opts] = setting;
      rules[id] = { severity: normalizeSeverity(sev), options: opts && typeof opts === 'object' ? opts : {} };
    } else if (setting && typeof setting === 'object') {
      const { severity, ...opts } = setting;
      rules[id] = { severity: normalizeSeverity(severity ?? 'warn'), options: opts };
    }
  }
  const ignore = Array.isArray(raw.ignore) ? raw.ignore.filter((g) => typeof g === 'string') : [];
  const baseline = typeof raw.baseline === 'string' && raw.baseline ? raw.baseline : null;
  return { rules, ignore, baseline, extends: raw.extends ?? [] };
}

export function loadConfigFile(configPath) {
  if (!fs.existsSync(configPath)) {
    const err = new Error(`Config file not found: ${configPath}`);
    err.code = 'ENOENT_CONFIG';
    throw err;
  }
  const text = fs.readFileSync(configPath, 'utf8');
  try {
    return resolveConfig(parseJsonc(text));
  } catch (e) {
    const err = new Error(`Invalid config JSON (${configPath}): ${e.message}`);
    err.code = 'INVALID_CONFIG';
    throw err;
  }
}

/** Locate .hangul-lintrc.json walking up from cwd; returns path or null. */
export function findConfigFile(cwd) {
  let dir = path.resolve(cwd);
  for (let depth = 0; depth < 6; depth++) {
    const candidate = path.join(dir, CONFIG_FILENAME);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function defaultConfigObject() {
  return {
    $schema: 'https://raw.githubusercontent.com/zciop/hangul-ui-lint/main/schema/hangul-lintrc.schema.json',
    extends: ['hangul-ui-lint/recommended'],
    ignore: ['**/node_modules/**', '**/dist/**'],
    rules: {
      'hangul/line-length': ['warn', { min: 28, max: 40 }],
      'hangul/min-font-size': ['warn', { body: 14, caption: 12, mobile: 16 }],
      'kwcag/contrast': 'error',
      'hangul/ai-copy': ['warn', { tone: 'haeyo', maxButtonLength: 20 }],
    },
    baseline: null,
  };
}

export const RECOMMENDED_RULES = {
  'hangul/keep-all': 'error',
  'hangul/line-height': 'warn',
  'hangul/letter-spacing': 'warn',
  'hangul/line-length': 'warn',
  'hangul/min-font-size': 'warn',
  'hangul/font-stack': 'warn',
  'hangul/break-all': 'error',
  'hangul/particle-split': 'error',
  'hangul/josa-mismatch': 'warn',
  'hangul/typographic-quotes': 'info',
  'hangul/spacing-consistency': 'info',
  'hangul/tabular-nums': 'warn',
  'kwcag/contrast': 'error',
  'kwcag/focus-visible': 'error',
  'kwcag/target-size': 'warn',
  'hangul/ai-copy': 'warn',
};
