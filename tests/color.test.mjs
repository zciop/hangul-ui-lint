import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseColor, relativeLuminance, contrastRatio, composite, suggestAccessibleColor, toHex,
  parseBackgroundShorthand, rgbToHsl, hslToRgb,
} from '../src/color.mjs';

test('parseColor: hex 3/6/8, rgb/rgba, hsl, named, transparent, invalid', () => {
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor('#8A8A8A'), { r: 138, g: 138, b: 138, a: 1 });
  assert.deepEqual(parseColor('#11223380'), { r: 17, g: 34, b: 51, a: 128 / 255 });
  assert.deepEqual(parseColor('rgb(10, 20, 30)'), { r: 10, g: 20, b: 30, a: 1 });
  assert.deepEqual(parseColor('rgba(0,0,0,0.5)'), { r: 0, g: 0, b: 0, a: 0.5 });
  assert.deepEqual(parseColor('rgb(0 0 0 / 50%)'), { r: 0, g: 0, b: 0, a: 0.5 });
  assert.deepEqual(parseColor('hsl(0, 100%, 50%)'), { r: 255, g: 0, b: 0, a: 1 });
  assert.deepEqual(parseColor('white'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor('transparent'), { r: 0, g: 0, b: 0, a: 0 });
  assert.equal(parseColor('var(--fg)'), null);
  assert.equal(parseColor('currentColor'), null);
  assert.equal(parseColor('#12'), null);
  assert.equal(parseColor('not-a-color'), null);
});

test('relativeLuminance: black 0, white 1, monotonic', () => {
  assert.equal(relativeLuminance({ r: 0, g: 0, b: 0 }), 0);
  assert.ok(Math.abs(relativeLuminance({ r: 255, g: 255, b: 255 }) - 1) < 1e-9);
  const l1 = relativeLuminance(parseColor('#555555'));
  const l2 = relativeLuminance(parseColor('#888888'));
  assert.ok(l2 > l1);
});

test('contrastRatio: black/white = 21:1, symmetric', () => {
  const b = parseColor('#000');
  const w = parseColor('#fff');
  assert.ok(Math.abs(contrastRatio(b, w) - 21) < 1e-9);
  assert.ok(Math.abs(contrastRatio(w, b) - 21) < 1e-9);
  assert.ok(Math.abs(contrastRatio(w, w) - 1) < 1e-9);
});

test('contrastRatio: #8A8A8A on #FFFFFF = 3.45:1 (below 4.5, passes 3:1 large text)', () => {
  const fg = parseColor('#8a8a8a');
  const bg = parseColor('#ffffff');
  const ratio = contrastRatio(fg, bg);
  assert.ok(Math.abs(ratio - 3.4497) < 0.01, `ratio=${ratio}`);
  assert.equal(ratio.toFixed(2), '3.45');
  assert.ok(ratio < 4.5);
  assert.ok(ratio >= 3);
});

test('contrastRatio: white on #1d4ed8 is above 4.5', () => {
  const ratio = contrastRatio(parseColor('#ffffff'), parseColor('#1d4ed8'));
  assert.ok(ratio > 6 && ratio < 7, `ratio=${ratio}`);
});

test('composite: 50% black over white = mid gray', () => {
  const out = composite({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 });
  assert.ok(Math.abs(out.r - 127.5) < 0.01);
  assert.equal(out.a, 1);
  const ratio = contrastRatio(out, parseColor('#ffffff'));
  assert.ok(ratio > 3.9 && ratio < 4.0, `ratio=${ratio}`); // ~3.95:1, fails 4.5
});

test('suggestAccessibleColor: darkens #8A8A8A on white until >= 4.5:1', () => {
  const fix = suggestAccessibleColor(parseColor('#8a8a8a'), parseColor('#ffffff'), 2.5 + 2);
  assert.ok(fix);
  assert.ok(fix.ratio >= 4.5, `ratio=${fix.ratio}`);
  assert.match(fix.hex, /^#[0-9A-F]{6}$/);
  // it should be a dark gray, not black: lightness moved the minimum amount
  const c = parseColor(fix.hex);
  assert.ok(c.r < 138 && c.r > 60, `too far: ${fix.hex}`);
  // 3:1 threshold is already satisfied by the original color
  const same = suggestAccessibleColor(parseColor('#8a8a8a'), parseColor('#ffffff'), 3);
  assert.equal(same.hex, '#8A8A8A');
});

test('suggestAccessibleColor: lightens dark blue on black', () => {
  const fix = suggestAccessibleColor(parseColor('#1d4ed8'), parseColor('#000000'), 4.5);
  assert.ok(fix);
  assert.ok(fix.ratio >= 4.5);
  const c = parseColor(fix.hex);
  assert.ok(relativeLuminance(c) > relativeLuminance(parseColor('#1d4ed8')));
});

test('toHex + hsl roundtrip', () => {
  assert.equal(toHex({ r: 138, g: 138, b: 138 }), '#8A8A8A');
  for (const hex of ['#1d4ed8', '#ff7f50', '#595959', '#ffffff', '#000000']) {
    const c = parseColor(hex);
    const { h, s, l } = rgbToHsl(c);
    const back = hslToRgb(h, s, l);
    assert.equal(toHex(back), hex.toUpperCase());
  }
});

test('parseBackgroundShorthand', () => {
  assert.deepEqual(parseBackgroundShorthand('#fff url(a.png) no-repeat'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseBackgroundShorthand('no-repeat center rgb(10, 20, 30)'), { r: 10, g: 20, b: 30, a: 1 });
  assert.equal(parseBackgroundShorthand('linear-gradient(#fff, #000)'), null);
  assert.equal(parseBackgroundShorthand('none'), null);
});
