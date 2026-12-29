// api.mjs — public programmatic API.
export { VERSION, lintTarget, computeScore, getRuleMetadata, buildIgnoreIndex } from './core.mjs';
export { RULES, RULE_MAP } from './rules/index.mjs';
export { RECOMMENDED_RULES, resolveConfig, loadConfigFile, findConfigFile, normalizeSeverity, parseJsonc } from './config.mjs';
export { formatText, formatJson } from './reporters.mjs';
export { toSarif } from './sarif.mjs';
export {
  parseColor, relativeLuminance, contrastRatio, composite, suggestAccessibleColor, toHex,
  parseBackgroundShorthand,
} from './color.mjs';
export {
  isHangulSyllable, countHangul, batchimIndex, hasBatchim, evaluateParticle, findJosaMismatches,
} from './josa.mjs';
export { collectFiles, buildProject, SUPPORTED_EXTENSIONS } from './scanner.mjs';
export { fingerprint, buildBaselineObject, applyBaseline } from './baseline.mjs';
export { runInit, workflowTemplate } from './init.mjs';
