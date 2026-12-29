// rules/index.mjs — the rule registry (16 rules).
import keepAll from './keep-all.mjs';
import lineHeight from './line-height.mjs';
import letterSpacing from './letter-spacing.mjs';
import lineLength from './line-length.mjs';
import minFontSize from './min-font-size.mjs';
import fontStack from './font-stack.mjs';
import breakAll from './break-all.mjs';
import particleSplit from './particle-split.mjs';
import josaMismatch from './josa-mismatch.mjs';
import typographicQuotes from './typographic-quotes.mjs';
import spacingConsistency from './spacing-consistency.mjs';
import tabularNums from './tabular-nums.mjs';
import contrast from './contrast.mjs';
import focusVisible from './focus-visible.mjs';
import targetSize from './target-size.mjs';
import aiCopy from './ai-copy.mjs';

export const RULES = [
  keepAll,
  lineHeight,
  letterSpacing,
  lineLength,
  minFontSize,
  fontStack,
  breakAll,
  particleSplit,
  josaMismatch,
  typographicQuotes,
  spacingConsistency,
  tabularNums,
  contrast,
  focusVisible,
  targetSize,
  aiCopy,
];

export const RULE_MAP = new Map(RULES.map((r) => [r.id, r]));
