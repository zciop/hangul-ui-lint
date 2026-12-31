# hangul-ui-lint

[![CI](https://github.com/zciop/hangul-ui-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/zciop/hangul-ui-lint/actions/workflows/ci.yml)

**Korean UI lint for Hangul typography, KWCAG 2.2 contrast, josa (particle) grammar, and AI-ish Korean copy.**
Zero dependencies · pure Node.js ESM (Node ≥ 18) · CLI + GitHub Action + SARIF 2.1.0 · MIT

한국어 UI 전용 정적 린터입니다. `word-break: keep-all` 빠짐, 영문 전용 자간, 12px 미만 한글, `word-break: break-all`, 조사(은/는·이/가·을/를…) 불일치, KWCAG 2.2 명도 대비(실제 WCAG 상대휘도 계산), `outline: none` 단독 사용, 44px 미만 터치 타깃, AI 번역투 카피를 **16개 룰**로 잡아냅니다. 의존성 0개, Node 18+ 에서 바로 실행됩니다.

```
✖ hangul/keep-all            14:7     한글 줄바꿈이 단어 중간에서 끊깁니다 (word-break: normal) — keep-all 권장 (.review-card p)
    → word-break: keep-all; overflow-wrap: break-word;
✖ kwcag/contrast             21:7     명도 대비 3.45:1 (#8A8A8A on #FFFFFF) — 4.5:1 필요 (.caption)
    → color: #767676 (4.54:1) — 명도만 조정한 제안
✖ hangul/particle-split      43:13    조사 '님이'가 </b> 밖으로 쪼개졌습니다 — 조사를 태그 안으로 넣으세요 (<b>…님이</b>)
▲ kwcag/target-size          31:7     터치 타깃 28×28px — 44×44px 이상 권장 (.chip-close)
▲ hangul/josa-mismatch       44:37    조사 불일치: '학교으로' → '학교로' ('학교' 끝소리: 받침 없음)
```

> **Scope, honestly (정직한 범위):** v0.1.0 is a **static source analyzer**. It reads `.html .htm .jsx .tsx .vue .svelte .css .scss .md` files and parses CSS/SCSS blocks, inline `style`, markup text nodes and JSX expressions — there is no browser, no DOM, no computed style, no Tab traversal yet. `kwcag/contrast` computes the real WCAG contrast ratio from the `color` / `background` declarations it can see; `kwcag/focus-visible` and `kwcag/target-size` are static approximations of the KWCAG checks (see each rule's note and [Limitations](#limitations--roadmap)). Browser-based measurement (Playwright), an ESLint plugin, and a Figma plugin are roadmap items, not shipped features.

**Paid Korean UI QA report (₩150,000 per service, one per 2 weeks)** — send one service (URL + CSS/HTML/TSX); I run `hangul-ui-lint` (16 rules) on the source, add a manual review of 5 key screens with before/after screenshots, and return a report with fix-ready CSS and copy. Open a [`qa-request` issue](https://github.com/zciop/hangul-ui-lint/issues/new?template=qa-request.yml) to apply. The tool itself stays free (MIT).

## 유료 점검 — 한국어 UI 점검 리포트

무료 CLI·GitHub Action(`hangul-ui-lint`)은 그대로 MIT로 공개되어 있습니다. 유료 상품은 **서비스 1개를 통째로 점검해 정리해 드리는 리포트**입니다 (₩150,000/서비스 1개 · 2주 1건 한도).

**받는 것**

- 16룰 자동 스캔 결과 (점수 · 위반 목록 · 고칠 위치)
- 주요 5개 화면 수동 점검 (실제 화면 캡처 기준)
- 전후 스크린샷 · 고칠 CSS·문구 예시 · 우선순위

| | 무료 CLI | 유료 점검 리포트 — ₩150,000 |
|---|---|---|
| 16룰 자동 스캔 | ✓ (직접 실행) | ✓ (대신 돌려 정리) |
| 주요 5개 화면 수동 점검 | — | ✓ |
| 전후 스크린샷 | — | ✓ |
| 고칠 CSS·문구 예시 · 우선순위 | — | ✓ |
| 진행 한도 | — | 2주 1건 |

**신청** — [이슈: 한국어 UI 점검 리포트 신청](https://github.com/zciop/hangul-ui-lint/issues/new?template=qa-request.yml)으로 서비스 이름·URL을 적어 주세요. 이 이슈는 공개 게시판이므로 비공개 저장소 코드·계정 정보는 올리지 마세요 — 신청을 확인한 뒤 비공개 전달 경로를 회신으로 안내드립니다.

**정직한 범위** — v0.1.0은 정적 소스 분석기입니다. 브라우저·DOM·computed style을 보지 않습니다(`kwcag/focus-visible`·`kwcag/target-size`는 정적 근사). `kwcag/contrast`는 `color`와 `background`가 같은 규칙(또는 `html`/`body`/`:root` 배경)에 보일 때만 계산하고 그라디언트·`var()` 배경은 건너뜁니다. 조사 규칙은 2음절 이상 독립 단어 휴리스틱입니다.

**무료로 직접 돌려 보기** — `node src/index.mjs ./src --fail-on error` (저장소 checkout 후 실행 · npm 미배포)

---

## Install & run

```bash
# from npm (once published)
npx hangul-ui-lint ./src

# or straight from a checkout — no install step needed
node src/index.mjs examples/bad-sample
node src/index.mjs examples/good-sample

# formats
npx hangul-ui-lint . --format text     # default, human readable
npx hangul-ui-lint . --format json
npx hangul-ui-lint . --format sarif --output hangul-ui.sarif

# CI gate
npx hangul-ui-lint . --fail-on error   # default: fail on error only
npx hangul-ui-lint . --fail-on warn    # fail on warnings too
npx hangul-ui-lint . --fail-on info    # any finding fails
npx hangul-ui-lint . --fail-on none    # report only
```

### CLI options

| Option | Description |
|---|---|
| `--format <text\|json\|sarif>` | Output format (default `text`) |
| `--output <file>` | Write the report to a file (stdout stays empty except text format) |
| `--fail-on <error\|warn\|info\|none>` | Exit code 1 when findings at/above this severity exist (default `error`) |
| `--config <path>` | Explicit `.hangul-lintrc.json` (otherwise discovered walking up from cwd) |
| `--baseline <path>` | Baseline file of known findings |
| `--write-baseline` | Record current findings into the baseline file and exit 0 |
| `--init` | Create `.hangul-lintrc.json` + `.github/workflows/hangul-ui-lint.yml` |
| `--force` | With `--init`, overwrite existing files |
| `--rules` | List the 16 rules |
| `--no-color` | Disable ANSI colors (also honours `NO_COLOR`) |
| `-v, --version` / `-h, --help` | Version / help |

**Exit codes:** `0` clean (under `--fail-on`), `1` findings at/above `--fail-on`, `2` usage/config/path error.

### Quick start in a repo

```bash
npx hangul-ui-lint --init   # writes .hangul-lintrc.json and a GitHub Actions workflow
npx hangul-ui-lint .
```

### GitHub Action

```yaml
name: hangul-ui-lint
on: [pull_request]
permissions: { contents: read, security-events: write }
jobs:
  hangul:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # ... start your dev server here if you later want browser-based checks
      - uses: zciop/hangul-ui-lint@v1
        with:
          path: .
          fail-on: error
          sarif: hangul-ui.sarif
      - uses: github/codeql-action/upload-sarif@v4
        if: always()
        with: { sarif_file: hangul-ui.sarif }
```

`action.yml` in this repository is a composite action: it runs `node src/index.mjs` from the action's own checkout (or `npx hangul-ui-lint@<version>` when `version` is set), writes the SARIF file, and exposes `score`, `errors`, `warnings` outputs. `npx hangul-ui-lint --init` writes this same workflow into your repo.
*The `v1` tag points at the v0.1.0 release; pinned version tags are `v0.1.0` and `v1` — see [Release status](#release-status).*

---

## Configuration — `.hangul-lintrc.json`

```json
{
  "extends": ["hangul-ui-lint/recommended"],
  "rules": {
    "hangul/line-length": ["warn", { "min": 28, "max": 40 }],
    "hangul/min-font-size": ["warn", { "body": 14, "caption": 12, "mobile": 16 }],
    "hangul/ai-copy": ["warn", { "tone": "haeyo", "maxButtonLength": 20 }],
    "kwcag/contrast": "error",
    "hangul/tabular-nums": "off"
  },
  "ignore": ["**/node_modules/**", "**/dist/**"],
  "baseline": ".hangul-baseline.json"
}
```

- Severities: `error` · `warn` (`warning`) · `info` · `off`. A rule setting may be a severity string, `[severity, options]`, or `{ "severity": …, ...options }`.
- JSON comments and trailing commas are tolerated.
- `ignore` globs are matched against paths relative to the current directory. Default ignores: `**/node_modules/**`, `**/.git/**`, `**/.test-tmp/**`, `**/dist/**/*.map`.
- A JSON Schema for editors lives at `schema/hangul-lintrc.schema.json`.

### Rule options

| Rule | Option (default) |
|---|---|
| `hangul/keep-all` | `minChars` (20) — minimum Hangul characters for the long-paragraph heuristic |
| `hangul/line-height` | `minBody` (1.5), `minHeading` (1.25), `maxBody` (1.9) |
| `hangul/letter-spacing` | `maxEm` (0.03), `minEm` (-0.02) |
| `hangul/line-length` | `min` (28), `max` (40) characters |
| `hangul/min-font-size` | `body` (14), `caption` (12), `mobile` (16) px |
| `hangul/josa-mismatch` | `allow` ([]) — strings to skip, e.g. `["고양를"]` |
| `hangul/tabular-nums` | `minNumbers` (3) |
| `kwcag/contrast` | `normal` (4.5), `large` (3) |
| `kwcag/target-size` | `size` (44) px |
| `hangul/ai-copy` | `tone` (`"haeyo"` or `"off"`), `maxButtonLength` (20) |

### Inline ignores (false-positive escape hatches)

| Where | Syntax |
|---|---|
| Next line in HTML / JSX / CSS | `<!-- hangul-ui-lint-disable-next-line hangul/keep-all kwcag/contrast -->` · `/* hangul-ui-lint-disable-next-line kwcag/target-size */` (no rule names = ignore all rules on that line) |
| An element and its subtree | `data-rule-ignore="hangul/ai-copy"` (or `data-rule-ignore` for all rules) |
| Copy dictionary only | `data-copy="ok"` on an element |

### Baseline — fail only on *new* violations

```bash
npx hangul-ui-lint . --write-baseline               # writes .hangul-baseline.json, exit 0
npx hangul-ui-lint . --baseline .hangul-baseline.json --fail-on error
```

Each finding gets a fingerprint `sha1(ruleId | file | normalized source line)[:16]`; counts are stored so duplicate lines are tracked. Baseline entries are excluded from the summary, score and exit code, and reported as `baselined` / `baseline 제외 N건`.

### Scoring

`score = clamp(100 − error×8 − warn×3 − info×1, 0, 100)` (same weights as the design spec). Reported with the summary counts; not a quality guarantee.

---

## Rules (16)

Static = parsed from source (CSS/SCSS blocks, inline `style`, JSX `style={{…}}`, markup text, markdown prose). "Heuristic" notes call out where a static analyzer cannot equal a browser.

| # | Rule ID | Default | What it flags | How it works (static) | Suggestion |
|---|---|---|---|---|---|
| 1 | `hangul/keep-all` | error | `word-break: normal` on a page with Korean; or long Korean text (≥20 Hangul chars) in a project with **no** `word-break` declaration at all | CSS / inline declaration + project-level heuristic (1 per file) | `word-break: keep-all; overflow-wrap: break-word;` |
| 2 | `hangul/line-height` | warn | Unitless ratio < 1.25 (headings: < 1.25; body: < 1.5); > 2.4 flagged as too loose. `px` ratios resolved against `font-size` in the same rule | CSS / inline declaration. Heading context detected by `h1–h6`, `heading`, `title`, `display` in the selector | `line-height: 1.6;` |
| 3 | `hangul/letter-spacing` | warn | Tracking > 0.03em or < −0.02em (px converted with same-rule `font-size`, else 16px) | CSS / inline declaration | `letter-spacing: 0;` / `-0.01em` |
| 4 | `hangul/line-length` | warn | `max-width` / `inline-size` in `em`/`rem` > 40 (≈ chars) or in `ch` > 80 (1ch ≈ 0.5 Korean em) | CSS / inline declaration (heuristic — measures the declared width, not rendered lines) | `max-width: 38em;` |
| 5 | `hangul/min-font-size` | warn (error < 12px) | `< 12px` → **error**; `12–13.99px` → warn unless the selector/class looks like a caption (`caption`, `meta`, `note`, `small`, `footnote`, `badge`, `chip`, …) | CSS / inline declaration (`px`, `rem`) | `font-size: 16px;` |
| 6 | `hangul/font-stack` | warn | `font-family` with no Korean-capable font (Pretendard, Noto Sans KR, Apple SD Gothic Neo, Malgun Gothic, SUIT, Spoqa Han Sans, Nanum Gothic, IBM Plex Sans KR, …) or no generic family | CSS / inline declaration; `monospace` and `var()` skipped | `font-family: Pretendard, "Noto Sans KR", system-ui, sans-serif;` |
| 7 | `hangul/break-all` | error | `word-break: break-all` when the project contains Korean; Tailwind class `break-all` (incl. variants like `md:break-all`) in JSX/HTML | CSS / inline declaration + `class` attribute | `word-break: keep-all; overflow-wrap: anywhere;` (URLs/code only) |
| 8 | `hangul/particle-split` | error | A particle left directly after a closing inline tag with no space: `<b>사장</b>님이`, `<span>단어</span>은` | Raw source regex (comments, `<script>`, `<style>`, `<pre>`, `<code>` masked) | Move the particle inside: `<b>사장님이</b>` |
| 9 | `hangul/josa-mismatch` | warn | Wrong particle for the 받침 of the preceding syllable: 은/는, 이/가, 을/를, 과/와, 으로/로, 이에요/예요 | Unicode arithmetic `(code − 0xAC00) % 28` (0 = no 받침, 8 = ㄹ); standalone words of 2+ syllables only, so verb endings like `먹는`/`하는` are not flagged | `학교으로` → `학교로` |
| 10 | `hangul/typographic-quotes` | info | Straight `"…"` / `'…'` around Korean; `...` next to Korean | Markup text nodes + markdown prose (not attributes, not code) | `“…”`, `‘…’`, `…` |
| 11 | `hangul/spacing-consistency` | info | Mixed number+unit spacing on one project: `3개` vs `3 개`; also `3 개` alone | Regex over text nodes / markdown; units 개·명·건·원·분·초·일·주·개월·년·회·번·층·잔·권·장·쪽 | `3개` (한글 맞춤법 제43항: 숫자+단위는 붙여 씀) |
| 12 | `hangul/tabular-nums` | warn | `<table>` or stats/price/metric-classed elements containing ≥3 numbers when `tabular-nums` is set nowhere in the project | Element range from markup parser + number count | `font-variant-numeric: tabular-nums;` |
| 13 | `kwcag/contrast` | error | Text contrast below 4.5:1 — or 3:1 for large text (≥24px, or ≥18.66px at weight ≥700). **Real WCAG 2.x relative luminance**; alpha composited over the background; `rgb()/rgba()/hsl()/hsla()/hex/named` | CSS / inline declaration with `color` + `background(-color)`, or project `html/body/:root` background; gradients and `var()` skipped | Computes the nearest accessible color by HSL-lightness binary search: `color: #767676 (4.54:1)` |
| 14 | `kwcag/focus-visible` | error | `outline: none/0/hidden` (or `outline-style: none`, `outline-width: 0`) removed without a visible replacement: on `:focus-visible` without `box-shadow`/visible outline, or anywhere on focus/interactive selectors when the project has no visible `:focus-visible` rule | CSS / inline declaration. The valid pattern `button:focus{outline:none}` + `button:focus-visible{outline:2px solid …}` passes | `:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }` |
| 15 | `kwcag/target-size` | warn | Interactive selectors (`button`, `a`, `input`, `select`, `summary`, `[role=button]`, `.btn`, `.chip-close`, `.icon-btn`, …) with `width`/`height`/`min-*` below 44px | CSS / inline declaration in `px`/`rem` (`%`, `auto`, `calc`, `var()` skipped) | `최소 44×44px (또는 ::before 로 히트 영역 확장)` |
| 16 | `hangul/ai-copy` | warn | 21 dictionary entries of AI-ish / mechanical Korean (`클릭하세요`, `클릭하십시오`, `눌러주세요`, `시작해보세요`, `확인해보세요`, `더 알아보기`, `액세스`, `당신의`, `이용자`, `하시기 바랍니다`, `제출하세요`, `로그인하세요`, `회원가입하세요`, `문의해주세요`, `구매하세요`, `지금 확인하세요`, `할 수 있습니다`, `에 대해`, `진행하기`, `완료되었습니다`, `시작되었습니다`); 합쇼체·해요체 tone mixing per file; `<button>` labels > 20 chars | Rule-based regex dictionary — **no LLM**; `data-copy="ok"` opts an element out | Natural B2C copy: `시작하기`, `내`, `고객`, `해 주세요`, `완료됐어요` |

### What changed from the 15-rule design sketch

The design table in `flagship-pipelines-deep-develop-2026-12-29.md` (§3.1) lists 15 browser-oriented rules. This static MVP ships 16: it drops two rules that need a rendered DOM — `hangul/orphan-line` (line boxes via `Range.getClientRects()`) and the computed-style version of `hangul/keep-all`/`kwcag/target-size` — and keeps their static forms, and adds `hangul/josa-mismatch` and `hangul/tabular-nums` (both named in the build brief). Every rule above is implemented and covered by tests; nothing is listed as a rule if it is not executed.

---

## Standards & basis

- **KWCAG 2.2 (한국형 웹 콘텐츠 접근성 지침 2.2)** — `5.4.3 명도 대비` (text 4.5:1, large text 3:1) → `kwcag/contrast`; `6.1.2 초점 이동과 표시` → `kwcag/focus-visible`; `6.1.3 터치 타깃` (권장 6.0mm 이상) → `kwcag/target-size`.
- **WCAG 2.x** — Relative-luminance contrast formula (WCAG 2.1 §1.4.3 / §1.4.11), 2.5.5 AAA 44×44 px target size.
- **한글 맞춤법 제43항** — numbers and counter units are written without a space (`3개`).
- **Korean particle allomorphy** — 은/는, 이/가, 을/를, 과/와, (으)로, 이에요/예요 selection by final consonant (표준어 규정).

---

## Limitations & roadmap

**Static limits (by design, stated plainly):**
- No browser → no computed styles, cascade resolution, pseudo-elements, `var()` values, media queries, or rendered line breaks. `orphan-line`, true focus-ring rendering, and real computed contrast are not measured.
- `kwcag/contrast` only evaluates rules where both `color` and a background are visible (same rule, inline style, or an `html`/`body`/`:root` background). Gradients, images, opacity stacks and inherited `color` chains are skipped rather than guessed.
- `kwcag/target-size` only checks explicit `width/height/min-*` declarations, not padding-inflated or pseudo-element hit areas.
- `hangul/josa-mismatch` is a heuristic for standalone 2+ syllable words; idiomatic exceptions can use the `allow` option or inline ignores.
- Markup parsing is a forgiving tokenizer, not a full HTML/JSX AST. JSX elements are only parsed inside an open element; `<script>` bodies are skipped.

**Not in this MVP (roadmap):** browser/DOM mode (Playwright) for computed contrast, focus Tab traversal and orphan lines · ESLint plugin (`eslint-plugin-hangul-ui`) · Figma plugin · hosted dashboard/Pro tier · npm publish, GitHub Marketplace listing.

---

## Development

```bash
node --test tests/*.test.mjs     # 55 tests (node:test), 0 failures
node src/index.mjs examples/bad-sample    # exit 1, 16/16 rules violated, score 0
node src/index.mjs examples/good-sample   # exit 0, 0 issues, score 100
node src/index.mjs --rules
```

Layout:

```
src/
  index.mjs        CLI entry (--format, --fail-on, --init, --baseline, --output, --rules)
  api.mjs          programmatic API
  core.mjs         orchestration, ignore directives, severity overrides, score
  scanner.mjs      file discovery, ignore globs, project model
  css-parser.mjs   CSS/SCSS block + declaration parser (nesting, &, at-rules)
  markup-parser.mjs HTML/JSX/TSX/Vue/Svelte tokenizer (elements, attrs, text, style, expr)
  color.mjs        color parsing, WCAG luminance, contrast, alpha compositing, suggestion
  josa.mjs         받침 arithmetic + particle validation
  baseline.mjs     fingerprints, baseline build/apply
  reporters.mjs    text / json formatters
  sarif.mjs        SARIF 2.1.0
  init.mjs         --init scaffold
  config.mjs       .hangul-lintrc.json resolution + defaults
  rules/           16 rule modules + registry
examples/bad-sample/   intentionally broken Korean UI (index.html, SignupForm.tsx)
examples/good-sample/  clean Korean UI (index.html, OrderCard.tsx) → 0 issues
tests/             node:test unit + integration + CLI tests
action.yml         composite GitHub Action
schema/            JSON Schema for .hangul-lintrc.json
```

Test coverage: color math (hex/rgb/hsl/alpha, luminance, contrast 21:1, 3.45:1, suggestions), 받침/josa validation, one or more cases per rule (fires + passes + ignore), config overrides, score, markdown/SCSS scanning, `data-rule-ignore`, and CLI behaviour (exit codes, JSON/SARIF structure, `--init`, baseline, `--output`).

---

## Release status

- **GitHub:** public repo [`zciop/hangul-ui-lint`](https://github.com/zciop/hangul-ui-lint), MIT. `main` is released as **`v0.1.0`** ([release](https://github.com/zciop/hangul-ui-lint/releases/tag/v0.1.0)); the moving **`v1`** tag points at the same commit, so `uses: zciop/hangul-ui-lint@v1` resolves to the root `action.yml`.
- **CI:** `.github/workflows/ci.yml` runs `npm test`, checks `examples/bad-sample` exits 1 and `examples/good-sample` exits 0, and validates the SARIF report on Node 18 / 20 / 22.
- **npm:** the package is prepared (`npm pack --dry-run` clean, `hangul-ui-lint@0.1.0` tarball), not yet published. To publish from a machine logged in to npm: `npm login && npm publish --access public`.
- **Still open (not in v0.1.0):** GitHub Marketplace listing, a demo repo running the Action, `good first issue` labels, before/after screenshots.
- No user data, no network calls, no telemetry are present in this code.

## License

MIT © 2026 zciop — see [LICENSE](LICENSE).
