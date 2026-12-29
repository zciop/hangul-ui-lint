// reporters.mjs — text and JSON formatters.
const ANSI = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m', green: '\x1b[32m', gray: '\x1b[90m',
};

const GLYPH = { error: '✖', warn: '▲', info: 'ℹ' };
const SEV_COLOR = { error: 'red', warn: 'yellow', info: 'cyan' };

function paint(enabled) {
  return (text, color) => (enabled && color && ANSI[color] ? `${ANSI[color]}${text}${ANSI.reset}` : text);
}

function scoreColor(score) {
  if (score >= 90) return 'green';
  if (score >= 70) return 'yellow';
  return 'red';
}

export function formatText(result, { color = false, version = '0.1.0' } = {}) {
  const c = paint(color);
  const lines = [];
  const s = result.summary;
  lines.push(c(`hangul-ui-lint v${version}`, 'bold'));
  lines.push('');
  const head = `한글 UI 점수 ${result.score}/100 · ${s.rulesEnabled}룰 중 ${s.rulesViolated}개 위반 (치명 ${s.errors} · 주의 ${s.warnings} · 정보 ${s.infos})`;
  lines.push(c(head, scoreColor(result.score)));
  lines.push(c(`${s.filesScanned}개 파일 검사 · 새 위반 ${s.total}건${result.baselined ? ` · baseline 제외 ${result.baselined}건` : ''}`, 'dim'));
  lines.push('');

  if (result.issues.length === 0) {
    lines.push(c('✔ 위반 없음 — 깨끗합니다.', 'green'));
  }

  let lastFile = null;
  for (const issue of result.issues) {
    if (issue.file !== lastFile) {
      if (lastFile !== null) lines.push('');
      lines.push(c(issue.file, 'bold'));
      lastFile = issue.file;
    }
    const col = SEV_COLOR[issue.severity];
    const loc = `${issue.line}:${issue.column}`;
    lines.push(`${c(GLYPH[issue.severity], col)} ${c(issue.ruleId.padEnd(26), col)} ${c(loc.padEnd(8), 'dim')} ${issue.message}`);
    if (issue.suggestion) {
      lines.push(c(`    → ${issue.suggestion}`, 'gray'));
    }
  }

  if (result.issues.length > 0) {
    lines.push('');
    lines.push(c(`✖ ${s.errors} errors  ▲ ${s.warnings} warnings  ℹ ${s.infos} info`, 'dim'));
  }
  if (result.unknownRules && result.unknownRules.length) {
    lines.push(c(`⚠ 알 수 없는 룰 ID: ${result.unknownRules.join(', ')}`, 'yellow'));
  }
  return lines.join('\n') + '\n';
}

export function formatJson(result, { version = '0.1.0' } = {}) {
  return JSON.stringify(
    {
      tool: 'hangul-ui-lint',
      version,
      score: result.score,
      summary: result.summary,
      baselined: result.baselined,
      issues: result.issues.map((i) => ({
        ruleId: i.ruleId,
        severity: i.severity,
        file: i.file,
        line: i.line,
        column: i.column,
        message: i.message,
        snippet: i.snippet ?? '',
        suggestion: i.suggestion ?? '',
        fingerprint: i.fingerprint ?? '',
      })),
    },
    null,
    2,
  ) + '\n';
}
