// text-utils.mjs — line/column lookup, snippets and small string helpers.

/** Build a line-start index for fast offset → line/column conversion (1-based). */
export function buildLineMap(content) {
  const starts = [0];
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return {
    starts,
    lineCount: starts.length,
    pos(offset) {
      const off = Math.max(0, Math.min(offset, content.length));
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= off) lo = mid; else hi = mid - 1;
      }
      return { line: lo + 1, column: off - starts[lo] + 1 };
    },
  };
}

/** Collapse whitespace and clip a one-line snippet. */
export function snippet(text, max = 60) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)) + '…';
}

/** Replace every character of `region` (keeping newlines) with spaces. */
export function blankRegion(text) {
  let out = '';
  for (const ch of text) {
    out += ch === '\n' || ch === '\r' ? ch : ' ';
  }
  return out;
}

/** Replace [start, end) of a string with spaces, preserving newlines/length. */
export function maskRange(source, start, end) {
  if (end <= start) return source;
  return source.slice(0, start) + blankRegion(source.slice(start, end)) + source.slice(end);
}

export function decodeEntities(text) {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

export function stripTags(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\{[^{}]*\}/g, ' ');
}
