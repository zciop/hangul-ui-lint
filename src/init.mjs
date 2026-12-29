// init.mjs — `hangul-ui-lint --init`: scaffold .hangul-lintrc.json + GitHub Action workflow.
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_FILENAME, defaultConfigObject } from './config.mjs';

export function workflowTemplate() {
  return `name: hangul-ui-lint

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read
  security-events: write

jobs:
  hangul-ui-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: hangul-ui-lint (SARIF)
        uses: zciop/hangul-ui-lint@v1
        with:
          path: .
          fail-on: error
          sarif: hangul-ui.sarif
      - name: Upload SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: hangul-ui.sarif
`;
}

export function runInit({ cwd = process.cwd(), force = false } = {}) {
  const created = [];
  const skipped = [];
  const write = (rel, content) => {
    const abs = path.join(cwd, rel);
    if (fs.existsSync(abs) && !force) {
      skipped.push(rel);
      return;
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
    created.push(rel);
  };

  write(CONFIG_FILENAME, JSON.stringify(defaultConfigObject(), null, 2) + '\n');
  write(path.join('.github', 'workflows', 'hangul-ui-lint.yml'), workflowTemplate());
  return { created, skipped };
}

export { CONFIG_FILENAME };
