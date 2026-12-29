// sarif.mjs — SARIF 2.1.0 output for GitHub code scanning.
const LEVEL_MAP = { error: 'error', warn: 'warning', info: 'note' };

export function toSarif(result, { rules, version = '0.1.0', toolUri = 'https://github.com/zciop/hangul-ui-lint' } = {}) {
  const ruleList = rules || [];
  const ruleIndex = new Map(ruleList.map((r, i) => [r.id, i]));
  const sarifRules = ruleList.map((r) => ({
    id: r.id,
    name: r.id.replace(/[^a-zA-Z0-9]/g, '_'),
    shortDescription: { text: r.description },
    fullDescription: { text: r.description },
    helpUri: r.docs,
    defaultConfiguration: { level: LEVEL_MAP[r.defaultSeverity] || 'warning' },
    properties: { tags: ['korean', 'ui', 'kwcag', 'hangul-ui-lint'] },
  }));

  const results = result.issues.map((issue) => ({
    ruleId: issue.ruleId,
    ruleIndex: ruleIndex.get(issue.ruleId) ?? -1,
    level: LEVEL_MAP[issue.severity] || 'warning',
    message: {
      text: issue.suggestion && !String(issue.message).includes(issue.suggestion)
        ? `${issue.message} → ${issue.suggestion}`
        : issue.message,
    },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: issue.file.split('\\').join('/'), uriBaseId: '%SRCROOT%' },
          region: { startLine: issue.line, startColumn: Math.max(1, issue.column || 1) },
        },
      },
    ],
    fingerprints: { 'hangulUiLint/v1': issue.fingerprint || '' },
    properties: {
      severity: issue.severity,
      snippet: issue.snippet || '',
      suggestion: issue.suggestion || '',
    },
  }));

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'hangul-ui-lint',
            version,
            informationUri: toolUri,
            rules: sarifRules,
          },
        },
        invocations: [{ executionSuccessful: true }],
        results,
        properties: {
          score: result.score,
          summary: result.summary,
        },
      },
    ],
  };
}
