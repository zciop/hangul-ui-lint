// color.mjs — CSS color parsing, WCAG 2.x relative luminance, contrast ratio,
// alpha compositing and an accessible-color suggestion (HSL lightness search).
// Zero dependencies. Pure functions.

const NAMED = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff',
  gray: '#808080', grey: '#808080', silver: '#c0c0c0', yellow: '#ffff00', orange: '#ffa500',
  purple: '#800080', pink: '#ffc0cb', brown: '#a52a2a', navy: '#000080', teal: '#008080',
  lime: '#00ff00', aqua: '#00ffff', cyan: '#00ffff', fuchsia: '#ff00ff', magenta: '#ff00ff',
  maroon: '#800000', olive: '#808000', darkgray: '#a9a9a9', darkgrey: '#a9a9a9',
  lightgray: '#d3d3d3', lightgrey: '#d3d3d3', dimgray: '#696969', dimgrey: '#696969',
  whitesmoke: '#f5f5f5', gainsboro: '#dcdcdc', gold: '#ffd700', coral: '#ff7f50',
  tomato: '#ff6347', crimson: '#dc143c', indigo: '#4b0082', violet: '#ee82ee',
  beige: '#f5f5dc', ivory: '#fffff0', khaki: '#f0e68c', salmon: '#fa8072',
  steelblue: '#4682b4', slategray: '#708090', slategrey: '#708090',
  royalblue: '#4169e1', dodgerblue: '#1e90ff', seagreen: '#2e8b57', forestgreen: '#228b22',
  midnightblue: '#191970', rebeccapurple: '#663399', tan: '#d2b48c', chocolate: '#d2691e',
};

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function parseHex(hex) {
  const h = hex.slice(1);
  if (!/^[0-9a-f]+$/i.test(h)) return null;
  let r, g, b, a = 1;
  if (h.length === 3 || h.length === 4) {
    r = parseInt(h[0] + h[0], 16);
    g = parseInt(h[1] + h[1], 16);
    b = parseInt(h[2] + h[2], 16);
    if (h.length === 4) a = parseInt(h[3] + h[3], 16) / 255;
  } else if (h.length === 6 || h.length === 8) {
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
    if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
  } else {
    return null;
  }
  return { r, g, b, a };
}

function parseChannel(token, max) {
  const t = token.trim();
  if (t.endsWith('%')) {
    const v = parseFloat(t);
    if (Number.isNaN(v)) return null;
    return clamp((v / 100) * max, 0, max);
  }
  const v = parseFloat(t);
  if (Number.isNaN(v)) return null;
  return clamp(v, 0, max);
}

function parseAlpha(token) {
  if (token === undefined) return 1;
  const t = token.trim();
  if (t.endsWith('%')) {
    const v = parseFloat(t);
    return Number.isNaN(v) ? 1 : clamp(v / 100, 0, 1);
  }
  const v = parseFloat(t);
  return Number.isNaN(v) ? 1 : clamp(v, 0, 1);
}

export function hslToRgb(h, s, l) {
  // h in [0,360), s,l in [0,1]
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0, g1 = 0, b1 = 0;
  if (hp >= 0 && hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255) };
}

export function rgbToHsl({ r, g, b }) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0, s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn: h = ((gn - bn) / d) % 6; break;
      case gn: h = (bn - rn) / d + 2; break;
      default: h = (rn - gn) / d + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

/**
 * Parse a CSS color string into { r, g, b, a } (r,g,b 0-255; a 0-1).
 * Returns null when the value cannot be resolved statically
 * (var(), currentColor, gradients, etc.).
 */
export function parseColor(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim().toLowerCase();
  if (!s) return null;
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (NAMED[s]) return parseHex(NAMED[s]);
  if (s.startsWith('#')) return parseHex(s);
  const rgb = /^rgba?\(\s*([^)]+)\)$/.exec(s);
  if (rgb) {
    const parts = rgb[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const r = parseChannel(parts[0], 255);
    const g = parseChannel(parts[1], 255);
    const b = parseChannel(parts[2], 255);
    if (r === null || g === null || b === null) return null;
    return { r, g, b, a: parseAlpha(parts[3]) };
  }
  const hsl = /^hsla?\(\s*([^)]+)\)$/.exec(s);
  if (hsl) {
    const parts = hsl[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const hm = /^(-?[\d.]+)(deg|rad|turn|grad)?$/.exec(parts[0]);
    if (!hm) return null;
    let h = parseFloat(hm[1]);
    if (hm[2] === 'rad') h = (h * 180) / Math.PI;
    else if (hm[2] === 'turn') h = h * 360;
    else if (hm[2] === 'grad') h = h * 0.9;
    const sp = parts[1].endsWith('%') ? parseFloat(parts[1]) / 100 : parseFloat(parts[1]);
    const lp = parts[2].endsWith('%') ? parseFloat(parts[2]) / 100 : parseFloat(parts[2]);
    if ([h, sp, lp].some(Number.isNaN)) return null;
    const { r, g, b } = hslToRgb(h, clamp(sp, 0, 1), clamp(lp, 0, 1));
    return { r, g, b, a: parseAlpha(parts[3]) };
  }
  return null;
}

/** WCAG 2.x relative luminance of an opaque sRGB color. */
export function relativeLuminance(color) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(color.r) + 0.7152 * lin(color.g) + 0.0722 * lin(color.b);
}

/** Composite fg over bg (both {r,g,b,a}); returns opaque color. */
export function composite(fg, bg) {
  const a = fg.a ?? 1;
  const ba = bg.a ?? 1;
  const outA = a + ba * (1 - a);
  if (outA === 0) return { r: 255, g: 255, b: 255, a: 1 };
  const blend = (f, b) => (f * a + b * ba * (1 - a)) / outA;
  return {
    r: blend(fg.r, bg.r),
    g: blend(fg.g, bg.g),
    b: blend(fg.b, bg.b),
    a: 1,
  };
}

/** WCAG contrast ratio between two opaque colors (1..21). */
export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function toHex({ r, g, b }) {
  const h = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

/**
 * Find the nearest color (same hue/saturation, lightness moved away from the
 * background) that reaches `threshold` contrast against `bg`.
 * Returns { color, hex, ratio } or null if unreachable (should not happen for
 * opaque colors since black/white always offer >= 4.58:1 at 4.5 target).
 */
export function suggestAccessibleColor(fg, bg, threshold) {
  const bgL = relativeLuminance(bg);
  // Which extreme is reachable?
  const blackRatio = (bgL + 0.05) / 0.05;
  const whiteRatio = 1.05 / (bgL + 0.05);
  const towardDark = blackRatio >= whiteRatio;
  const { h, s, l } = rgbToHsl(fg);
  const test = (lightness) => {
    const c = hslToRgb(h, s, clamp(lightness, 0, 1));
    return { c, ratio: contrastRatio(c, bg) };
  };
  const start = towardDark ? 0 : 1;
  if (contrastRatio(fg, bg) >= threshold) {
    return { color: fg, hex: toHex(fg), ratio: contrastRatio(fg, bg) };
  }
  // Check whether pure black / white can reach it at all.
  const extreme = towardDark ? hslToRgb(h, s, 0) : hslToRgb(h, s, 1);
  if (contrastRatio(extreme, bg) < threshold) {
    // Fall back to pure black or white, whichever is better.
    const fallback = towardDark ? { r: 0, g: 0, b: 0, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    const ratio = contrastRatio(fallback, bg);
    if (ratio >= threshold) return { color: fallback, hex: toHex(fallback), ratio };
    return null;
  }
  // Binary search lightness between current l and the extreme.
  let lo = towardDark ? 0 : l;
  let hi = towardDark ? l : 1;
  let best = extreme;
  let bestRatio = contrastRatio(extreme, bg);
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const { c, ratio } = test(mid);
    if (ratio >= threshold) {
      best = c;
      bestRatio = ratio;
      if (towardDark) lo = mid; else hi = mid;
    } else if (towardDark) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return { color: best, hex: toHex(best), ratio: bestRatio };
}

/** Try to pull a single solid background color out of a `background` shorthand. */
export function parseBackgroundShorthand(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v) return null;
  if (/gradient\(/i.test(v)) return null; // gradients: cannot be reduced to one color
  // strip url(...) and quotes
  const cleaned = v.replace(/url\([^)]*\)/gi, ' ').replace(/(["'])[^"']*\1/g, ' ');
  // split on whitespace at paren depth 0 so rgb(10, 20, 30) stays one token
  const tokens = [];
  let cur = '';
  let depth = 0;
  for (const ch of cleaned) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (/\s/.test(ch) && depth === 0) {
      if (cur) tokens.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  for (const t of tokens) {
    const c = parseColor(t);
    if (c) return c;
  }
  return null;
}

export { NAMED as NAMED_COLORS };
