// scanner.mjs — recursive file discovery, ignore globs, and the project model
// (CSS rules, inline styles, markup text nodes, markdown prose) that rules run on.

import fs from 'node:fs';
import path from 'node:path';
import { buildLineMap, blankRegion, decodeEntities } from './text-utils.mjs';
import { parseCss, parseInlineDeclarations } from './css-parser.mjs';
import { parseMarkup } from './markup-parser.mjs';

export const SUPPORTED_EXTENSIONS = ['.html', '.htm', '.jsx', '.tsx', '.vue', '.svelte', '.css', '.scss', '.md'];
export const MARKUP_EXTENSIONS = new Set(['.html', '.htm', '.jsx', '.tsx', '.vue', '.svelte']);
export const DEFAULT_IGNORE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/.test-tmp/**',
  '**/dist/**/*.map',
];

export function globToRegExp(glob) {
  let g = String(glob).replace(/\\/g, '/');
  let out = '^';
  let i = 0;
  while (i < g.length) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') { out += '(?:.*/)?'; i += 3; continue; }
        out += '.*'; i += 2; continue;
      }
      out += '[^/]*'; i++; continue;
    }
    if (c === '?') { out += '[^/]'; i++; continue; }
    if (c === '{') {
      const close = g.indexOf('}', i);
      if (close !== -1) {
        out += '(?:' + g.slice(i + 1, close).split(',').map(escapeRe).join('|') + ')';
        i = close + 1; continue;
      }
    }
    out += escapeRe(c);
    i++;
  }
  out += '$';
  return new RegExp(out);
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchesAnyGlob(relPath, globs) {
  const p = relPath.replace(/\\/g, '/');
  return globs.some((g) => globToRegExp(g).test(p));
}

export function toPosix(p) {
  return p.split(path.sep).join('/');
}

/** Recursively collect supported files under a file or directory target. */
export function collectFiles(target, { cwd = process.cwd(), ignore = [] } = {}) {
  const abs = path.resolve(cwd, target);
  if (!fs.existsSync(abs)) {
    const err = new Error(`Path not found: ${target}`);
    err.code = 'ENOENT_TARGET';
    throw err;
  }
  const ignoreGlobs = [...DEFAULT_IGNORE, ...ignore];
  const results = [];
  const stat = fs.statSync(abs);
  const rootBase = stat.isDirectory() ? abs : path.dirname(abs);

  const pushFile = (fileAbs) => {
    const ext = path.extname(fileAbs).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.includes(ext)) return;
    let rel = toPosix(path.relative(cwd, fileAbs));
    if (rel.startsWith('..') || path.isAbsolute(rel)) rel = toPosix(path.relative(rootBase, fileAbs));
    if (matchesAnyGlob(rel, ignoreGlobs)) return;
    results.push({ abs: fileAbs, rel, ext });
  };

  if (stat.isFile()) {
    pushFile(abs);
  } else {
    const walk = (dir) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const ent of entries) {
        if (ent.name === 'node_modules' || ent.name === '.git') continue;
        const full = path.join(dir, ent.name);
        const rel = toPosix(path.relative(cwd, full));
        if (matchesAnyGlob(rel, ignoreGlobs)) continue;
        if (ent.isDirectory()) walk(full);
        else if (ent.isFile()) pushFile(full);
      }
    };
    walk(abs);
  }
  results.sort((a, b) => a.rel.localeCompare(b.rel));
  return results;
}

/** Parse markdown prose: drop front-matter, code fences, inline code and link URLs. */
function parseMarkdown(content, { pos }) {
  const n = content.length;
  let masked = content;
  // front matter
  const fm = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(masked);
  if (fm) masked = blankRegion(fm[0]) + masked.slice(fm[0].length);
  // fenced code blocks
  masked = masked.replace(/^([ \t]*)(```|~~~)[^\n]*\n[\s\S]*?^\1\2[^\n]*$/gm, (m) => blankRegion(m));
  // inline code
  masked = masked.replace(/`[^`\n]*`/g, (m) => blankRegion(m));
  // link / image URLs: keep the visible text
  masked = masked.replace(/\]\([^)\n]*\)/g, (m) => ']' + blankRegion(m.slice(1)));
  const texts = [];
  let offset = 0;
  const lines = masked.split('\n');
  for (let li = 0; li < lines.length; li++) {
    const rawLine = lines[li];
    const trimmed = rawLine.trim();
    if (trimmed) {
      const lead = rawLine.length - rawLine.trimStart().length;
      const p = pos(offset + lead);
      texts.push({
        text: decodeEntities(trimmed),
        raw: trimmed,
        offset: offset + lead,
        line: p.line,
        column: p.column,
        kind: 'md',
        ancestors: [],
      });
    }
    offset += rawLine.length + 1;
  }
  return texts;
}

const ATTR_TEXT_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

function selectorFromElement(el) {
  let sel = el.tag;
  const cls = (el.attrs.class || '').replace(/^\{.*\}$/, '').trim();
  if (cls) {
    for (const c of cls.split(/\s+/).filter(Boolean)) sel += `.${c}`;
  }
  const id = (el.attrs.id || '').trim();
  if (id) sel += `#${id}`;
  return sel;
}

/**
 * Build the project model from collected files.
 * @returns project
 */
export function buildProject(fileEntries) {
  const files = [];
  const cssRules = [];
  const texts = []; // every textual unit (markup text, attrs, expressions, markdown)
  const markupDocs = [];

  for (const entry of fileEntries) {
    const content = fs.readFileSync(entry.abs, 'utf8');
    const lineMap = buildLineMap(content);
    const pos = (offset) => lineMap.pos(offset);
    const file = { ...entry, content, lineMap };
    files.push(file);

    if (entry.ext === '.css' || entry.ext === '.scss') {
      const rules = parseCss(content, { pos, baseOffset: 0, origin: 'css', meta: { file: entry.rel } });
      for (const r of rules) { r.file = entry.rel; cssRules.push(r); }
      continue;
    }

    if (entry.ext === '.md') {
      const mdTexts = parseMarkdown(content, { pos });
      for (const t of mdTexts) { t.file = entry.rel; texts.push(t); }
      continue;
    }

    if (MARKUP_EXTENSIONS.has(entry.ext)) {
      const ext = entry.ext.slice(1);
      const doc = parseMarkup(content, { ext, pos });
      // <style> blocks
      for (const block of doc.styleBlocks) {
        const rules = parseCss(block.content, { pos, baseOffset: block.offset, origin: 'style', meta: { file: entry.rel } });
        for (const r of rules) { r.file = entry.rel; cssRules.push(r); }
      }
      // inline style attributes → rule with selector from the element
      for (const el of doc.elements) {
        if (Object.prototype.hasOwnProperty.call(el.attrs, 'style') && el.attrs.style) {
          const styleAttr = el.attrList.find((a) => a.name === 'style');
          let styleValue = el.attrs.style;
          let valueStart = styleAttr && styleAttr.valueOffset >= 0 ? styleAttr.valueOffset : el.offset;
          if (styleAttr && styleAttr.quote === '{') {
            // JSX style={{ color: 'red' }} — only handle simple object-literal styles
            const inner = /\{[\s\S]*\}/.exec(styleValue);
            if (inner) {
              const decls = [];
              const pairRe = /(['"]?)([a-zA-Z-]+)\1\s*:\s*(?:'([^']*)'|"([^"]*)"|(\d+(?:\.\d+)?%?))/g;
              const SIZE_PROPS = new Set(['width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'fontSize', 'lineHeight', 'letterSpacing', 'padding', 'margin']);
              let pm;
              while ((pm = pairRe.exec(styleValue)) !== null) {
                const abs = valueStart + pm.index;
                const p = pos(abs);
                const kebab = pm[2].replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
                let val = pm[3] ?? pm[4] ?? pm[5] ?? '';
                if (pm[5] !== undefined && SIZE_PROPS.has(pm[2])) val += 'px';
                decls.push({ prop: kebab.toLowerCase(), value: val, important: false, offset: abs, line: p.line, column: p.column });
              }
              if (decls.length) {
                cssRules.push({
                  file: entry.rel, selector: selectorFromElement(el), decls,
                  line: el.line, column: el.column, origin: 'inline', meta: { file: entry.rel, element: el },
                });
              }
            }
          } else {
            const decls = parseInlineDeclarations(styleValue, valueStart, pos);
            if (decls.length) {
              cssRules.push({
                file: entry.rel, selector: selectorFromElement(el), decls,
                line: el.line, column: el.column, origin: 'inline', meta: { file: entry.rel, element: el },
              });
            }
          }
        }
      }
      // text nodes
      for (const t of doc.texts) {
        t.file = entry.rel;
        texts.push(t);
      }
      // attribute copy (placeholder / title / aria-label / alt / submit value)
      for (const el of doc.elements) {
        for (const a of el.attrList) {
          if (!ATTR_TEXT_ATTRS.includes(a.name) && !(a.name === 'value' && (el.tag === 'input' || el.tag === 'button'))) continue;
          if (!a.value || a.valueOffset < 0) continue;
          let value = a.value;
          let absOffset = a.valueOffset;
          if (a.quote === '{') {
            // JSX placeholder={"..."} → take the first string literal
            const sm = /(['"`])((?:\\.|(?!\1).)*)\1/.exec(value);
            if (!sm) continue;
            value = sm[2];
            absOffset = a.valueOffset + sm.index + 1;
          }
          if (!/[\uAC00-\uD7A3]/.test(value)) continue;
          const p = pos(absOffset);
          texts.push({
            text: decodeEntities(value),
            raw: value,
            offset: absOffset,
            line: p.line,
            column: p.column,
            kind: 'attr',
            attrName: a.name,
            element: el,
            ancestors: [...el.ancestors, el],
            file: entry.rel,
          });
        }
      }
      markupDocs.push({ file: entry.rel, ...doc });
      continue;
    }
  }

  const hasKorean = texts.some((t) => /[\uAC00-\uD7A3]/.test(t.text));
  const koreanTextCount = texts.filter((t) => (t.kind === 'text' || t.kind === 'md') && /[\uAC00-\uD7A3]/.test(t.text)).length;

  return { files, cssRules, texts, markupDocs, hasKorean, koreanTextCount };
}
