// render-rules.mjs — `--render` Pro 렌더 룰셋 (8룰).
//
// 입력: probe.browser.js 가 브라우저에서 잰 measurement 객체 (순수 JSON)
// 출력: 정적 린터와 같은 모양의 finding 배열 ({ selector, message, snippet, suggestion, severity? })
//       → index.mjs 가 file/line/column 을 붙여 공통 리포트(SARIF 포함)로 합친다.
//
// 이 파일은 브라우저 없이 돌기 때문에 모든 판정을 단위 테스트할 수 있다.
import { contrastRatio, toHex, suggestAccessibleColor } from '../color.mjs';

const RULE_PREFIX = 'render/';

const CAPTION_SELECTOR = /(caption|meta|note|small|footnote|badge|chip|label|hint|helper|timestamp|time|date)/i;

function short(ruleId) {
  return ruleId.startsWith(RULE_PREFIX) ? ruleId.slice(RULE_PREFIX.length) : ruleId;
}

/** data-rule-ignore / 규칙 설정에서 이 룰이 꺼졌는지. */
export function ignored(block, ruleId) {
  const raw = (block && block.ignore || '').trim();
  if (!raw) return false;
  if (raw === '*' || raw === 'all') return true;
  const names = raw.split(/[\s,]+/);
  return names.includes(ruleId) || names.includes(short(ruleId));
}

function textSnippet(text, max = 60) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function avgCharsPerLine(block) {
  const lines = (block.lines || []).filter((l) => l.chars > 0);
  if (!lines.length) return 0;
  return lines.reduce((sum, l) => sum + l.chars, 0) / lines.length;
}

function totalChars(block) {
  return (block.lines || []).reduce((sum, l) => sum + l.chars, 0);
}

// ---------------------------------------------------------------- 1. 단어 중간 줄바꿈
// word-break: break-all 이면 단어 수와 상관없이 error. 그 외(normal/keep-all)는
// 한 블록에서 두 곳 이상 끊겼을 때만 warn — 한국어 기본값(normal)이 음절 단위로 끊기는 것 자체가 원인이라
// 한 곳짜리는 소음이 된다.
function wordBreakMid(measurement, options) {
  const out = [];
  const minBroken = options.minBroken != null ? options.minBroken : 2;
  for (const b of measurement.blocks || []) {
    if (ignored(b, 'render/word-break-mid')) continue;
    const broken = (b.brokenWords || []).filter((w) => w.parts >= 2);
    if (!broken.length) continue;
    const isBreakAll = b.wordBreak === 'break-all';
    if (!isBreakAll && broken.length < minBroken) continue;
    const sample = broken.slice(0, 3).map((w) => `‘${w.word}’`).join(' · ');
    out.push({
      selector: b.path,
      severity: isBreakAll ? 'error' : 'warn',
      message: `단어가 음절 중간에서 끊겼습니다 — ${sample}${broken.length > 3 ? ` 외 ${broken.length - 3}개` : ''} (word-break: ${b.wordBreak})`,
      snippet: textSnippet(b.text),
      suggestion: 'word-break: keep-all; overflow-wrap: break-word;',
      data: { brokenWords: broken.map((w) => w.word), wordBreak: b.wordBreak },
    });
  }
  return out;
}

// ---------------------------------------------------------------- 2. 390px 가로 넘침
function overflow(measurement, options) {
  const vw = measurement.viewport ? measurement.viewport.width : 0;
  const doc = measurement.doc || {};
  if (!vw || doc.scrollWidth == null || doc.clientWidth == null) return [];
  const over = doc.scrollWidth - doc.clientWidth;
  if (over <= 1) return [];
  const limit = options.maxOverflowPx != null ? options.maxOverflowPx : 1;
  if (over <= limit) return [];
  const list = (measurement.overflowers || []).slice(0, 3).map((o) => `${o.path} (${o.width}px, right ${o.right}px)`);
  return [{
    selector: (measurement.overflowers && measurement.overflowers[0] ? measurement.overflowers[0].path : 'html'),
    severity: 'error',
    message: `${vw}px 뷰포트에서 가로 스크롤이 생깁니다 — 문서 폭 ${doc.scrollWidth}px (넘침 ${over}px)`,
    snippet: list.join(' · '),
    suggestion: 'width: 100%; max-width: 100%; 를 쓰고, 고정 px 폭은 min()/clamp() 로 바꾸세요.',
    data: { viewportWidth: vw, scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, offenders: measurement.overflowers || [] },
  }];
}

// ---------------------------------------------------------------- 3. 외톨이 줄
function orphanLine(measurement, options) {
  const out = [];
  const minChars = options.minChars != null ? options.minChars : 12;
  const orphanChars = options.orphanChars != null ? options.orphanChars : 2;
  const narrowRatio = options.narrowLineRatio != null ? options.narrowLineRatio : 0.14;
  for (const b of measurement.blocks || []) {
    if (ignored(b, 'render/orphan-line')) continue;
    if (/^h[1-6]$/i.test(b.tag || '')) continue; // 제목은 한 줄에 한 어절만 남기도 정상
    if ((b.lineCount || 0) < 2) continue;
    const total = totalChars(b);
    if (total < minChars) continue;
    const last = (b.lines || [])[b.lines.length - 1];
    if (!last) continue;
    const widest = Math.max(...(b.lines || []).map((l) => l.width || 0), 1);
    const narrowLast = (last.width || 0) / widest < narrowRatio && last.chars >= 1;
    if (last.chars > orphanChars && !narrowLast) continue;
    if (last.chars === 0) continue;
    out.push({
      selector: b.path,
      severity: 'warn',
      message: `외톨이 줄 — 마지막 줄에 ‘${last.text || last.chars + '자'}’(${last.chars}자)만 남았습니다`,
      snippet: textSnippet(b.text),
      suggestion: '문장을 조금 줄이거나, 해당 구절에 white-space: nowrap; / <span> 로 묶어 줄을 다시 나누세요.',
      data: { lastLineChars: last.chars, lineCount: b.lineCount },
    });
  }
  return out;
}

// ---------------------------------------------------------------- 4. 실제 렌더 명도 대비
function computedContrast(measurement, options) {
  const out = [];
  const normal = options.normal != null ? options.normal : 4.5;
  const large = options.large != null ? options.large : 3;
  for (const b of measurement.blocks || []) {
    if (ignored(b, 'render/contrast')) continue;
    if (!b.color || !b.bg) continue;
    if (!b.fontSize) continue;
    const fg = { r: b.color.r, g: b.color.g, b: b.color.b, a: 1 };
    const bg = { r: b.bg.r, g: b.bg.g, b: b.bg.b, a: 1 };
    const isLarge = b.fontSize >= 24 || (b.fontSize >= 18.66 && (b.fontWeight || 400) >= 700);
    const need = isLarge ? large : normal;
    const ratio = contrastRatio(fg, bg);
    if (ratio + 1e-9 >= need) continue;
    const fix = suggestAccessibleColor(fg, bg, need); // → { color, hex, ratio } | null
    out.push({
      selector: b.path,
      severity: 'error',
      message: `실제 렌더 대비 ${ratio.toFixed(2)}:1 (${toHex(fg)} on ${toHex(bg)}, ${b.fontSize}px) — ${need}:1 필요`,
      snippet: textSnippet(b.text),
      suggestion: fix ? `color: ${fix.hex} (${fix.ratio.toFixed(2)}:1) — 명도만 조정한 제안` : `색 대비를 ${need}:1 이상으로 올리세요.`,
      data: { ratio, fontSize: b.fontSize, bgSource: b.bgSource },
    });
  }
  return out;
}

// ---------------------------------------------------------------- 5. 실제 렌더 글자 크기
function renderedFontSize(measurement, options) {
  const out = [];
  const body = options.body != null ? options.body : 14;
  const caption = options.caption != null ? options.caption : 12;
  for (const b of measurement.blocks || []) {
    if (ignored(b, 'render/font-size')) continue;
    const fs = b.fontSize;
    if (!fs) continue;
    if (fs < caption) {
      out.push({
        selector: b.path,
        severity: 'error',
        message: `실제 렌더 글자 크기 ${fs}px — ${caption}px 미만 한글은 획이 뭉칩니다`,
        snippet: textSnippet(b.text),
        suggestion: `font-size: ${body}px; /* 캡션도 ${caption}px 이상 */`,
        data: { fontSize: fs },
      });
    } else if (fs < body && !CAPTION_SELECTOR.test(b.path)) {
      out.push({
        selector: b.path,
        severity: 'warn',
        message: `실제 렌더 글자 크기 ${fs}px — 본문 기준 ${body}px 이상 권장`,
        snippet: textSnippet(b.text),
        suggestion: `font-size: ${body}px;`,
        data: { fontSize: fs },
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- 6. 한 줄 글자 수(가독선)
function lineLength(measurement, options) {
  const out = [];
  const max = options.max != null ? options.max : 40; // 정적 hangul/line-length 기본 max(40자)와 맞춘다
  for (const b of measurement.blocks || []) {
    if (ignored(b, 'render/line-length')) continue;
    if ((b.lineCount || 0) < 2) continue;
    const avg = avgCharsPerLine(b);
    if (avg <= max) continue;
    out.push({
      selector: b.path,
      severity: 'warn',
      message: `한 줄에 평균 ${Math.round(avg)}자 — ${max}자 넘으면 눈이 줄을 놓칩니다 (${b.lineCount}줄)`,
      snippet: textSnippet(b.text),
      suggestion: `max-width: ${Math.round(max * 0.5)}em; /* 한글 1자 ≈ 1em */`,
      data: { avgCharsPerLine: Math.round(avg), lineCount: b.lineCount },
    });
  }
  return out;
}

// ---------------------------------------------------------------- 7. 실제 터치 타깃
function renderedTargetSize(measurement, options) {
  const out = [];
  const min = options.size != null ? options.size : 44;
  const bad = options.errorBelow != null ? options.errorBelow : 24;
  for (const t of measurement.targets || []) {
    if (ignored(t, 'render/target-size')) continue;
    if (t.width >= min && t.height >= min) continue;
    const label = t.text ? `‘${textSnippet(t.text, 24)}’` : t.tag;
    out.push({
      selector: t.path,
      severity: (t.width < bad || t.height < bad) ? 'error' : 'warn',
      message: `실제 히트 영역 ${t.width}×${t.height}px — ${min}×${min}px 이상 권장 (${label})`,
      snippet: `${t.tag} ${t.width}×${t.height}`,
      suggestion: 'min-width/min-height: 44px; 또는 ::before 로 히트 영역 확장',
      data: { width: t.width, height: t.height },
    });
  }
  return out;
}

// ---------------------------------------------------------------- 8. 글자 잘림
function textClipped(measurement, options) {
  const out = [];
  for (const b of measurement.blocks || []) {
    if (ignored(b, 'render/text-clipped')) continue;
    if (!b.textTruncated) continue;
    const hiddenX = b.overflowX === 'hidden' || b.overflowX === 'clip';
    if (!hiddenX) continue;
    if (b.textOverflow === 'ellipsis') continue;
    if ((b.lineClamp || 0) > 0) continue;
    const cut = Math.max(0, (b.scrollWidth || 0) - (b.clientWidth || 0));
    out.push({
      selector: b.path,
      severity: 'warn',
      message: `글이 잘립니다 — 표시 폭 ${b.clientWidth}px, 실제 글 폭 ${b.scrollWidth}px (${cut}px 잘림, 말줄임 없음)`,
      snippet: textSnippet(b.text),
      suggestion: 'text-overflow: ellipsis; /* 또는 overflow: visible / 줄바꿈 허용 */',
      data: { cut, overflowX: b.overflowX, textOverflow: b.textOverflow },
    });
  }
  return out;
}

export const RENDER_RULES = [
  { id: 'render/word-break-mid', defaultSeverity: 'error', description: '렌더된 단어가 음절 중간에서 끊기지 않는가 (Range 실측)', run: wordBreakMid },
  { id: 'render/overflow', defaultSeverity: 'error', description: '측정 뷰포트(기본 390px)에서 가로 스크롤이 생기지 않는가', run: overflow },
  { id: 'render/orphan-line', defaultSeverity: 'warn', description: '문단 마지막 줄에 1~2자만 남지 않는가', run: orphanLine },
  { id: 'render/contrast', defaultSeverity: 'error', description: '실제 계산된 색으로 WCAG 대비를 넘는가 (상속·알파 합성)', run: computedContrast },
  { id: 'render/font-size', defaultSeverity: 'warn', description: '렌더된 글자 크기가 본문 14px / 캡션 12px 이상인가', run: renderedFontSize },
  { id: 'render/line-length', defaultSeverity: 'warn', description: '한 줄 평균 글자 수가 40자를 넘지 않는가', run: lineLength },
  { id: 'render/target-size', defaultSeverity: 'warn', description: '실제 히트 영역이 44×44px 이상인가', run: renderedTargetSize },
  { id: 'render/text-clipped', defaultSeverity: 'warn', description: 'overflow:hidden 으로 글자가 잘리지 않는가(말줄임 없음)', run: textClipped },
];

export const RENDER_RULE_MAP = new Map(RENDER_RULES.map((r) => [r.id, r]));

const SEV = ['error', 'warn', 'info', 'off'];
function normSeverity(v, fallback) {
  const s = String(v || '').toLowerCase();
  if (s === 'warning') return 'warn';
  return SEV.includes(s) ? s : fallback;
}

/**
 * measurement 한 벌 → finding 배열. 정적 린터와 같은 점수 가중치(error 8 · warn 3 · info 1)를 쓴다.
 * @param {object} measurement probe 결과
 * @param {object} [opts]
 * @param {object} [opts.rules] 규칙별 설정 { 'render/overflow': 'off' | ['warn', {…}] | {severity, ...} }
 * @param {string} [opts.file] finding 에 붙일 파일 경로(기본: measurement.url)
 */
export function runRenderRules(measurement, opts = {}) {
  const file = opts.file || measurement.url || 'page';
  const settings = opts.rules || {};
  const findings = [];
  const ruleStats = [];

  for (const rule of RENDER_RULES) {
    const raw = settings[rule.id];
    let severity = rule.defaultSeverity;
    let options = {};
    let configured = false; // 설정에서 심각도를 명시했으면 그 값을 모든 finding 에 적용한다
    if (typeof raw === 'string') { severity = normSeverity(raw, severity); configured = true; }
    else if (Array.isArray(raw)) { severity = normSeverity(raw[0], severity); options = raw[1] || {}; configured = raw[0] != null; }
    else if (raw && typeof raw === 'object') { severity = normSeverity(raw.severity, severity); options = raw; configured = raw.severity != null; }
    if (severity === 'off') {
      ruleStats.push({ id: rule.id, status: 'off', issues: 0, severity: 'off' });
      continue;
    }
    let found = [];
    try {
      found = rule.run(measurement, options) || [];
    } catch (e) {
      throw Object.assign(new Error(`렌더 룰 ${rule.id} 평가 실패: ${e.message}`), { code: 'RULE' });
    }
    for (const f of found) {
      findings.push({
        ruleId: rule.id,
        severity: configured ? severity : normSeverity(f.severity, severity),
        file,
        line: 1,
        column: 1,
        message: f.message,
        snippet: f.snippet || '',
        suggestion: f.suggestion || '',
        domPath: f.selector || '',
        data: f.data,
      });
    }
    ruleStats.push({ id: rule.id, status: found.length ? 'fail' : 'pass', issues: found.length, severity });
  }

  const counts = { errors: 0, warnings: 0, infos: 0 };
  for (const f of findings) {
    if (f.severity === 'error') counts.errors++;
    else if (f.severity === 'warn') counts.warnings++;
    else counts.infos++;
  }
  const score = Math.max(0, Math.min(100, 100 - (counts.errors * 8 + counts.warnings * 3 + counts.infos * 1)));

  return {
    file,
    viewport: measurement.viewport,
    doc: measurement.doc,
    findings,
    counts,
    score,
    rules: ruleStats,
    summary: {
      rulesEnabled: ruleStats.filter((r) => r.status !== 'off').length,
      rulesViolated: new Set(findings.map((f) => f.ruleId)).size,
      blocks: (measurement.blocks || []).length,
      targets: (measurement.targets || []).length,
      total: findings.length,
    },
  };
}
