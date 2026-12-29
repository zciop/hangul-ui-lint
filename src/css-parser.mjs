// css-parser.mjs — a small, dependency-free CSS/SCSS declaration extractor.
// It does not build a full AST; it walks blocks, tracks selector nesting
// (including SCSS `&`) and emits flat { selector, decls[] } rules with
// absolute line/column positions. @media/@supports/@layer/@container blocks are
// unwrapped; @keyframes/@font-face/@property bodies are skipped.

/** Strip comments while preserving string length (offsets stay valid). */
function stripCommentsKeepLen(text) {
  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    if (text[i] === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      out += text.slice(i, stop).replace(/[^\n\r]/g, ' ');
      i = stop;
      continue;
    }
    if (text[i] === '"' || text[i] === "'") {
      const q = text[i];
      let j = i + 1;
      while (j < n) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === q) { j++; break; }
        j++;
      }
      out += text.slice(i, j);
      i = j;
      continue;
    }
    out += text[i];
    i++;
  }
  return out;
}

/** Read from i until a top-level ';', '{' or '}' (respecting strings/parens/comments). */
function readChunk(src, i, end) {
  let j = i;
  let paren = 0;
  let bracket = 0;
  let quote = null;
  for (; j < end; j++) {
    const c = src[j];
    if (quote) {
      if (c === '\\') { j++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && src[j + 1] === '*') {
      const k = src.indexOf('*/', j + 2);
      j = k === -1 ? end : k + 1;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (c === '[') bracket++;
    else if (c === ']') bracket = Math.max(0, bracket - 1);
    else if (paren === 0 && bracket === 0) {
      if (c === ';' || c === '{' || c === '}') {
        return { text: src.slice(i, j), start: i, end: j, terminator: c };
      }
    }
  }
  return { text: src.slice(i, end), start: i, end, terminator: 'eof' };
}

/** Skip a balanced { ... } block starting right after its opening '{'. */
function skipBalanced(src, i, end) {
  let depth = 1;
  let j = i;
  let quote = null;
  for (; j < end; j++) {
    const c = src[j];
    if (quote) {
      if (c === '\\') { j++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && src[j + 1] === '*') {
      const k = src.indexOf('*/', j + 2);
      j = k === -1 ? end : k + 1;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return j + 1;
    }
  }
  return end;
}

function combineSelectors(parents, child) {
  const children = splitSelectorList(child);
  if (!parents || parents.length === 0) return children;
  const out = [];
  for (const p of parents) {
    for (const c of children) {
      if (c.includes('&')) out.push(c.replace(/&/g, p));
      else out.push(`${p} ${c}`);
    }
  }
  return out;
}

export function splitSelectorList(sel) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let cur = '';
  for (const c of sel) {
    if (quote) { cur += c; if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(Boolean);
}

/** Parse declarations out of a single declaration string chunk (e.g. inline style). */
export function parseInlineDeclarations(styleText, absoluteStart, pos) {
  const decls = [];
  const cleaned = stripCommentsKeepLen(styleText);
  let i = 0;
  const n = cleaned.length;
  while (i < n) {
    // next top-level ';'
    let j = i;
    let paren = 0;
    let quote = null;
    for (; j < n; j++) {
      const c = cleaned[j];
      if (quote) { if (c === '\\') { j++; continue; } if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'") { quote = c; continue; }
      if (c === '(') paren++;
      else if (c === ')') paren = Math.max(0, paren - 1);
      else if (c === ';' && paren === 0) break;
    }
    const seg = cleaned.slice(i, j);
    const colon = seg.indexOf(':');
    if (colon > 0) {
      const rawProp = seg.slice(0, colon);
      const prop = rawProp.trim().toLowerCase();
      let value = seg.slice(colon + 1).trim();
      let important = false;
      if (/!important\s*$/i.test(value)) {
        important = true;
        value = value.replace(/\s*!important\s*$/i, '').trim();
      }
      if (prop) {
        const leading = rawProp.length - rawProp.trimStart().length;
        const p = pos(absoluteStart + i + leading);
        decls.push({
          prop, value, important,
          offset: absoluteStart + i + leading,
          line: p.line, column: p.column,
        });
      }
    }
    i = j + 1;
  }
  return decls;
}

/**
 * Parse a CSS/SCSS source string into flat rules.
 * @returns {{ selector: string, decls: object[], line: number, column: number }[]}
 */
export function parseCss(source, { pos, baseOffset = 0, origin = 'css', meta = null } = {}) {
  const rules = [];
  const n = source.length;
  const cleaned = stripCommentsKeepLen(source);

  function walk(i, end, selectors) {
    let current = null; // current open rule for this block
    while (i < end) {
      // skip whitespace & comments
      while (i < end && /\s/.test(cleaned[i])) i++;
      if (i >= end) break;
      if (cleaned[i] === '/' && cleaned[i + 1] === '*') {
        const k = cleaned.indexOf('*/', i + 2);
        i = k === -1 ? end : k + 2;
        continue;
      }
      if (cleaned[i] === '}') return i + 1;
      if (cleaned[i] === ';') { i++; continue; }
      const chunk = readChunk(cleaned, i, end);
      const text = stripCommentsKeepLen(chunk.text).trim();
      if (chunk.terminator === '{') {
        // close current open rule marker so later decls in the parent start a new rule object
        if (current) current._closed = true;
        current = null;
        const bodyStart = chunk.end + 1;
        if (text.startsWith('@')) {
          const atName = text.slice(1).split(/[\s({]/)[0].toLowerCase();
          if (['keyframes', '-webkit-keyframes', '-moz-keyframes', 'font-face', 'page', 'property', 'counter-style', 'font-feature-values'].includes(atName)) {
            i = skipBalanced(cleaned, bodyStart, end);
            continue;
          }
          // group at-rules (@media, @supports, @layer, @container, @scope, @document)
          i = walk(bodyStart, end, selectors);
          continue;
        }
        const next = combineSelectors(selectors, text);
        i = walk(bodyStart, end, next);
        continue;
      }
      if (text && !text.startsWith('@')) {
        const selector = selectors.length ? selectors.join(', ') : '';
        // locate the trimmed start of the declaration inside chunk.text
        const lead = chunk.text.length - chunk.text.trimStart().length;
        const colon = findColon(chunk.text);
        if (colon > 0) {
          const rawProp = chunk.text.slice(0, colon);
          const prop = rawProp.trim().toLowerCase();
          if (prop && !/[\s]/.test(prop.replace(/^-/, ''))) {
            let value = chunk.text.slice(colon + 1).trim();
            let important = false;
            if (/!important\s*$/i.test(value)) {
              important = true;
              value = value.replace(/\s*!important\s*$/i, '').trim();
            }
            // strip trailing comment residue inside value
            value = stripCommentsKeepLen(value).trim();
            const leading = rawProp.length - rawProp.trimStart().length;
            const off = baseOffset + chunk.start + leading;
            const p = pos(off);
            const decl = { prop, value, important, offset: off, line: p.line, column: p.column };
            if (!current) {
              const sp = pos(off);
              current = { selector, decls: [], line: sp.line, column: sp.column, origin, meta };
              rules.push(current);
            }
            current.decls.push(decl);
          }
        }
      }
      if (chunk.terminator === '}') return chunk.end + 1;
      i = chunk.end + (chunk.terminator === ';' ? 1 : 0);
      if (chunk.terminator === 'eof') break;
    }
    return i;
  }

  walk(0, n, []);
  // remove internal marker
  for (const r of rules) delete r._closed;
  return rules.filter((r) => Object.keys(r).some((k) => k === 'decls') && (r.decls.length > 0 || r.selector));
}

function findColon(cssText) {
  let depth = 0;
  let quote = null;
  for (let k = 0; k < cssText.length; k++) {
    const c = cssText[k];
    if (quote) { if (c === '\\') { k++; continue; } if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ':' && depth === 0) return k;
  }
  return -1;
}
