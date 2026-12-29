// markup-parser.mjs — lightweight tokenizer for HTML / JSX / TSX / Vue / Svelte.
// It extracts: <style> blocks, open elements (tag, attrs, ranges), text nodes
// (with their ancestor stack) and JSX/template expression string literals.
// It is intentionally forgiving: malformed markup never throws.

import { decodeEntities } from './text-utils.mjs';

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

const RAW_SKIP = new Set(['script']);

const EXPR_EXT = new Set(['jsx', 'tsx', 'vue', 'svelte']);

export function parseMarkup(content, { ext = 'html', pos } = {}) {
  const lower = content.toLowerCase();
  const n = content.length;
  const styleBlocks = [];
  const elements = [];
  const texts = [];
  const comments = [];
  const stack = [];
  let i = 0;

  function currentAncestors() {
    return stack.slice();
  }

  function closeElement(tag, at) {
    for (let k = stack.length - 1; k >= 0; k--) {
      if (stack[k].tag === tag) {
        for (let m = stack.length - 1; m >= k; m--) {
          if (stack[m].endOffset === null) stack[m].endOffset = at;
        }
        stack.length = k;
        return;
      }
    }
  }

  function pushText(raw, offset, kind = 'text') {
    if (!raw) return;
    const text = decodeEntities(raw);
    if (!text.trim()) return;
    const p = pos(offset);
    texts.push({
      text,
      raw,
      offset,
      line: p.line,
      column: p.column,
      kind,
      ancestors: currentAncestors(),
    });
  }

  function parseAttrs(openTagText, absOffset, from) {
    const attrs = {};
    const attrList = [];
    let k = from;
    const len = openTagText.length;
    while (k < len) {
      while (k < len && /[\s/]/.test(openTagText[k])) k++;
      if (k >= len || openTagText[k] === '>') break;
      const nameStart = k;
      while (k < len && !/[\s=/>]/.test(openTagText[k])) k++;
      const name = openTagText.slice(nameStart, k).toLowerCase();
      if (!name) { k++; continue; }
      while (k < len && /\s/.test(openTagText[k])) k++;
      let value = '';
      let valueOffset = -1;
      let quote = '';
      if (openTagText[k] === '=') {
        k++;
        while (k < len && /\s/.test(openTagText[k])) k++;
        const q = openTagText[k];
        if (q === '"' || q === "'") {
          quote = q;
          const close = openTagText.indexOf(q, k + 1);
          const end = close === -1 ? len : close;
          value = openTagText.slice(k + 1, end);
          valueOffset = absOffset + k + 1;
          k = end + 1;
        } else if (q === '{') {
          quote = '{';
          let depth = 0;
          let sq = null;
          let j = k;
          for (; j < len; j++) {
            const c = openTagText[j];
            if (sq) { if (c === '\\') { j++; continue; } if (c === sq) sq = null; continue; }
            if (c === '"' || c === "'" || c === '`') { sq = c; continue; }
            if (c === '{') depth++;
            else if (c === '}') { depth--; if (depth === 0) break; }
          }
          value = openTagText.slice(k, j + 1);
          valueOffset = absOffset + k;
          k = j + 1;
        } else {
          const vs = k;
          while (k < len && !/[\s>]/.test(openTagText[k])) k++;
          value = openTagText.slice(vs, k);
          valueOffset = absOffset + vs;
        }
      }
      attrs[name] = value;
      if (name === 'classname') attrs.class = attrs.class || value;
      attrList.push({ name, value, valueOffset, quote });
    }
    return { attrs, attrList };
  }

  function readExpression(start) {
    // content[start] === '{' — returns index just after matching '}'
    let depth = 0;
    let quote = null;
    let j = start;
    for (; j < n; j++) {
      const c = content[j];
      if (quote) {
        if (c === '\\') { j++; continue; }
        if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) return j + 1;
      }
    }
    return n;
  }

  while (i < n) {
    const c = content[i];
    if (c === '<') {
      // comment
      if (content.startsWith('<!--', i)) {
        const k = content.indexOf('-->', i + 4);
        const stop = k === -1 ? n : k + 3;
        comments.push({ text: content.slice(i, stop), offset: i });
        const p = pos(i);
        comments[comments.length - 1].line = p.line;
        const endLine = pos(stop).line;
        comments[comments.length - 1].endLine = endLine;
        i = stop;
        continue;
      }
      // doctype / declaration / processing instruction
      if (content[i + 1] === '!' || content[i + 1] === '?') {
        const k = content.indexOf('>', i);
        i = k === -1 ? n : k + 1;
        continue;
      }
      // closing tag
      if (content[i + 1] === '/') {
        const m = /^<\/([a-zA-Z][\w:.-]*)\s*>/.exec(content.slice(i, i + 80));
        if (m) {
          const tag = m[1].toLowerCase();
          closeElement(tag, i);
          i += m[0].length;
          continue;
        }
        i++;
        continue;
      }
      // opening tag
      const m = /^<([a-zA-Z][\w:.-]*)/.exec(content.slice(i, i + 80));
      if (m) {
        const tag = m[1].toLowerCase();
        // find end of open tag
        let j = i + m[0].length;
        let quote = null;
        let brace = 0;
        for (; j < n; j++) {
          const ch = content[j];
          if (quote) {
            if (ch === '\\' && quote !== '{') { j++; continue; }
            if (ch === quote) quote = null;
            continue;
          }
          if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
          if (ch === '{') brace++;
          else if (ch === '}') brace = Math.max(0, brace - 1);
          else if (ch === '>' && brace === 0) break;
        }
        const openTagText = content.slice(i, j + 1);
        const selfClosing = /\/\s*>$/.test(openTagText) || VOID_ELEMENTS.has(tag) || (ext === 'vue' && false);
        const { attrs, attrList } = parseAttrs(openTagText, i, m[0].length);
        const p = pos(i);
        const element = {
          tag,
          attrs,
          attrList,
          offset: i,
          line: p.line,
          column: p.column,
          childrenStart: j + 1,
          endOffset: selfClosing ? j + 1 : null,
          selfClosing,
          ancestors: currentAncestors(),
        };
        elements.push(element);

        if (RAW_SKIP.has(tag)) {
          const closeRe = new RegExp(`</${tag}\\s*>`, 'i');
          const rest = content.slice(j + 1);
          const cm = closeRe.exec(rest);
          const closeAt = cm ? j + 1 + cm.index : n;
          if (!selfClosing) closeElement(tag, closeAt);
          i = closeAt;
          continue;
        }
        if (tag === 'style') {
          const cm = /<\/style\s*>/i.exec(content.slice(j + 1));
          const closeAt = cm ? j + 1 + cm.index : n;
          styleBlocks.push({ content: content.slice(j + 1, closeAt), offset: j + 1 });
          if (!selfClosing) closeElement(tag, closeAt);
          i = closeAt;
          continue;
        }
        if (!selfClosing) stack.push(element);
        i = j + 1;
        continue;
      }
      // stray '<' treated as text
      pushText('<', i);
      i++;
      continue;
    }

    // text run until next '<' (and, for JSX-like files inside an element, '{')
    let k = i;
    const allowExpr = EXPR_EXT.has(ext) && stack.length > 0;
    let bufStart = i;
    while (k < n) {
      const ch = content[k];
      if (ch === '<') break;
      if (allowExpr && ch === '{') {
        // flush text before expression
        if (k > bufStart) pushText(content.slice(bufStart, k), bufStart);
        const endExpr = readExpression(k);
        const exprText = content.slice(k, endExpr);
        // collect string literals inside the expression
        const strRe = /(['"`])((?:\\.|(?!\1).)*)\1/g;
        let sm;
        while ((sm = strRe.exec(exprText)) !== null) {
          const inner = sm[2];
          if (!inner.trim()) continue;
          // position of the literal contents
          const absOffset = k + sm.index + 1;
          if (/[\uAC00-\uD7A3]/.test(inner)) {
            // decode escape sequences minimally
            const decoded = inner
              .replace(/\\n/g, ' ')
              .replace(/\\t/g, ' ')
              .replace(/\\(['"`\\])/g, '$1');
            const p = pos(absOffset);
            texts.push({
              text: decoded,
              raw: inner,
              offset: absOffset,
              line: p.line,
              column: p.column,
              kind: 'expr',
              ancestors: currentAncestors(),
            });
          }
        }
        k = endExpr;
        bufStart = k;
        continue;
      }
      k++;
    }
    if (k > bufStart) pushText(content.slice(bufStart, k), bufStart);
    if (k === i) { i++; continue; }
    i = k;
  }

  for (const el of stack) if (el.endOffset === null) el.endOffset = n;
  // any unclosed element from earlier pops
  for (const el of elements) if (el.endOffset === null) el.endOffset = n;

  return { styleBlocks, elements, texts, comments };
}

export { VOID_ELEMENTS };
