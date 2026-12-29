// _shared.mjs — helpers shared by rule modules.

export function findDecl(rule, prop) {
  let found = null;
  for (const d of rule.decls) {
    if (d.prop === prop) found = d; // last declaration wins
  }
  return found;
}

export function findDecls(rule, prop) {
  return rule.decls.filter((d) => d.prop === prop);
}

/** Parse an absolute-ish CSS length into px. `emPx` is the px basis for em. */
export function parseLengthPx(value, { remPx = 16, emPx = 16 } = {}) {
  if (typeof value !== 'string') return null;
  const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em|pt|pc|in|cm|mm)?$/i.exec(value.trim());
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (Number.isNaN(num)) return null;
  const unit = (m[2] || 'px').toLowerCase();
  switch (unit) {
    case 'px': return num;
    case 'rem': return num * remPx;
    case 'em': return num * emPx;
    case 'pt': return num * (96 / 72);
    case 'pc': return num * 16;
    case 'in': return num * 96;
    case 'cm': return num * (96 / 2.54);
    case 'mm': return num * (96 / 25.4);
    default: return null;
  }
}

export function findFontSizePx(rule) {
  const d = findDecl(rule, 'font-size');
  if (!d) return null;
  return parseLengthPx(d.value, { emPx: 16 });
}

const CAPTION_RE = /caption|meta|note|small|footnote|helper|hint|helper-text|badge|chip|disclaimer|legal|fine-print|timestamp|byline|eyebrow|overline/i;

/** Does a rule look like caption/small print context? (selector or inline element classes) */
export function isCaptionLike(rule) {
  if (!rule) return false;
  const classes = rule.meta?.element?.attrs?.class || '';
  return CAPTION_RE.test(rule.selector || '') || CAPTION_RE.test(classes);
}

const HEADING_RE = /(^|[\s,>+~])h[1-6](?=$|[\s,.:#\[>+~)])|heading|headline|title|display/i;

/** Does a rule look like a heading/title context? */
export function isHeadingLike(rule) {
  if (!rule) return false;
  const classes = rule.meta?.element?.attrs?.class || '';
  return HEADING_RE.test(rule.selector || '') || HEADING_RE.test(classes);
}

const INTERACTIVE_TAG_RE = /(^|[\s,>+~()])(button|a|input|select|textarea|summary|label)(?=$|[\s,.:#>[)+~])/i;
const INTERACTIVE_ROLE_RE = /\[role\s*=\s*["']?(button|link|tab|checkbox|switch|menuitem)["']?\]/i;
const INTERACTIVE_CLASS_RE = /(^|[^a-zA-Z0-9])(btn|button|chip|icon-btn|close|tab|toggle|cta|fab|checkbox|radio|switch|seg|pill|link-btn|nav-link)([^a-zA-Z0-9]|$)/i;

export function isInteractiveSelector(selector) {
  if (!selector) return false;
  return INTERACTIVE_TAG_RE.test(selector) || INTERACTIVE_ROLE_RE.test(selector) || INTERACTIVE_CLASS_RE.test(selector);
}

export function selectorParts(selector) {
  return String(selector || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/** "3.0" style formatting without trailing zeros. */
export function fmt(n, digits = 2) {
  const v = Number(n.toFixed(digits));
  return String(v);
}

export function isHangulText(s) {
  return /[\uAC00-\uD7A3]/.test(s || '');
}

export function countHangulLocal(s) {
  const m = String(s || '').match(/[\uAC00-\uD7A3]/g);
  return m ? m.length : 0;
}
