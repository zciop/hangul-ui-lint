// tests/helpers.mjs — temp project fixtures for rule tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintTarget, resolveConfig } from '../src/api.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let counter = 0;

export function makeProject(files) {
  const dir = path.join(ROOT, '.test-tmp', `t${process.pid}-${Date.now()}-${counter++}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

/** Lint an in-memory file map as its own temp project. */
export function lintFiles(files, { config } = {}) {
  const dir = makeProject(files);
  try {
    return lintTarget('.', {
      cwd: dir,
      config: config ? resolveConfig(config) : undefined,
      skipBaseline: true,
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Findings filtered to one rule id. */
export function byRule(result, ruleId) {
  return result.issues.filter((i) => i.ruleId === ruleId);
}

export const KOREAN_TEXT = '<p>매일 아침 구운 빵을 정성껏 준비하는 동네 빵집이에요.</p>';
