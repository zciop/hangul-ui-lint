// baseline.mjs — record existing violations so only new ones fail CI.
import crypto from 'node:crypto';

export function lineAt(content, line) {
  if (!content) return '';
  const lines = content.split('\n');
  return (lines[line - 1] ?? '').replace(/\r$/, '');
}

export function normalizeLine(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

/** Stable identity of an issue: rule + file + normalized source line (plus occurrence-independent). */
export function fingerprint(issue, contentByFile) {
  const content = contentByFile instanceof Map ? contentByFile.get(issue.file) : contentByFile;
  const lineText = normalizeLine(lineAt(content, issue.line));
  const h = crypto.createHash('sha1').update(`${issue.ruleId}|${issue.file}|${lineText}`).digest('hex');
  return h.slice(0, 16);
}

export function attachFingerprints(issues, contentByFile) {
  for (const issue of issues) issue.fingerprint = fingerprint(issue, contentByFile);
  return issues;
}

export function buildBaselineObject(issues, { tool = 'hangul-ui-lint', version = '0.1.0' } = {}) {
  const counts = {};
  for (const issue of issues) {
    counts[issue.fingerprint] = (counts[issue.fingerprint] ?? 0) + 1;
  }
  return {
    version: 1,
    tool,
    toolVersion: version,
    generatedAt: new Date().toISOString(),
    note: 'Existing violations recorded by `hangul-ui-lint --write-baseline`. Finding keys are sha1(ruleId|file|normalized line) prefixes; counts allow duplicate lines.',
    findings: counts,
  };
}

/** Split issues into { kept, baselined } according to a baseline object (counts consumed per fingerprint). */
export function applyBaseline(issues, baseline) {
  const findings = baseline && typeof baseline === 'object' && baseline.findings ? baseline.findings : {};
  const remaining = { ...findings };
  const kept = [];
  let baselined = 0;
  for (const issue of issues) {
    const fp = issue.fingerprint;
    if (remaining[fp] > 0) {
      remaining[fp] -= 1;
      baselined += 1;
      continue;
    }
    kept.push(issue);
  }
  return { kept, baselined };
}
