import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

function parseHex(hex) {
  const h = hex.replace('#', '').trim();
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function relLum(rgb) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
function contrast(hexA, hexB) {
  const l1 = relLum(parseHex(hexA)), l2 = relLum(parseHex(hexB));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function parseRootTokens(css) {
  const out = {};
  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\}/);
  if (!rootMatch) return out;
  for (const m of rootMatch[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) out[m[1]] = m[2].trim();
  return out;
}
function assertInBehavior(pkgText) {
  const pkg = JSON.parse(pkgText);
  assert.ok((pkg.scripts['test:behavior'] || '').includes('tests/arena-e207-interactive-token.test.mjs'), 'registered in behavior');
  assert.ok(!(pkg.scripts['test:static'] || '').includes('tests/arena-e207-interactive-token.test.mjs'), 'not duplicated in static');
}

const read = (p) => fs.readFileSync(p, 'utf8');

test('E2-07 ND --arena-interactive 与 --arena-interactive-hi 在本地 token 层定义且不声明 --brand-*', () => {
  const tokens = read('src/games/_shared/arena-t6-tokens.css');
  assert.ok(tokens.includes('--arena-interactive: #4F46E5;'));
  assert.ok(tokens.includes('--arena-interactive-hi: #818CF8;'));
  const root = parseRootTokens(tokens);
  assert.equal(root['--arena-interactive'].toUpperCase(), '#4F46E5');
  assert.equal(root['--arena-interactive-hi'].toUpperCase(), '#818CF8');
  assert.ok(!/--brand-[a-z0-9-]+\s*:/i.test(tokens));
});

test('E2-07 ND 开关 on、Sheet 焦点环与离开主按钮统一消费交互家族色 token', () => {
  const css = read('src/games/_shared/arena-t6.css');
  const onRule = css.match(/\.arena-sheet-row\[aria-checked="true"\] \.arena-sheet-pill\s*\{[^}]*\}/)[0];
  assert.ok(onRule.includes('background: var(--arena-interactive);'), '开关 on 背景直接等于 --arena-interactive');
  assert.ok(!onRule.includes('--arena-accent'), '开关 on 不再用旧 --arena-accent');
  const focusRules = css.match(/:focus-visible[^{]*\{[^}]*outline:[^}]*\}/g) || [];
  const sheetFocus = focusRules.filter((r) => r.includes('arena-sheet'));
  assert.ok(sheetFocus.length > 0 && sheetFocus.every((r) => r.includes('var(--arena-interactive-hi, #818CF8)')), 'Sheet 焦点环统一 hi token');
  assert.ok(css.includes('background: var(--arena-interactive, #4F46E5);'), '离开确认主按钮同源 --arena-interactive');
});

test('E2-07 ND 非文本对比度：旋钮 #E9ECFF 对交互底色 ≥3:1，hi 焦点环对深底 ≥3:1', () => {
  const root = parseRootTokens(read('src/games/_shared/arena-t6-tokens.css'));
  assert.ok(contrast('#E9ECFF', root['--arena-interactive']) >= 3, 'knob vs switch on bg');
  assert.ok(contrast(root['--arena-interactive-hi'], root['--arena-bg']) >= 3, 'focus ring hi vs arena bg');
  assert.ok(contrast(root['--arena-interactive-hi'], root['--arena-surface']) >= 3, 'focus ring hi vs arena surface');
  assert.ok(contrast('#FFFFFF', root['--arena-interactive']) >= 4.5, 'white text on primary button');
  assertInBehavior(read('package.json'));
});
