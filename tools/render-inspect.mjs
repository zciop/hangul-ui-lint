// render-inspect.mjs — 픽스처를 실제 Chromium으로 재서 측정값·렌더 위반을 보여 주는 개발용 도구.
// 실행: node tools/render-inspect.mjs examples/render-bad 390x844
//   (Chromium 경로를 직접 지정하려면 HANGUL_RENDER_CHROMIUM=/path/to/chrome,
//    playwright-core 를 다른 곳에 설치했다면 HANGUL_RENDER_RESOLVE=/path/to/node_modules)
import { runRenderLint, parseViewports } from '../src/render/index.mjs';

const target = process.argv[2] || 'examples/render-bad';
const viewports = process.argv[3] || '1280x900,390x844';

const res = await runRenderLint({
  target: target.includes('/index.html') ? target : `${target.replace(/\/$/, '')}/index.html`,
  viewports: parseViewports(viewports),
  screenshotDir: 'tests/shots',
});

console.log(JSON.stringify({ viewports: res.viewports, counts: res.counts, score: res.score, rules: res.rules }, null, 2));
console.log('\n--- findings ---');
for (const f of res.findings) {
  console.log(`[${f.severity}] ${f.ruleId} ${f.message}`);
  console.log(`    @ ${f.selector}`);
  if (f.snippet) console.log(`    “${f.snippet}”`);
}
