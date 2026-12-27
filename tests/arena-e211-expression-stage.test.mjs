import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('E2-11: renderExpressionStage 挂在 render() 唯一渲染出口，直接消费模块状态且不泄露答案', () => {
  const ts = read('src/games/24-game/index.ts');
  assert.match(ts, /function renderExpressionStage\(\): void/);
  const renderBody = ts.slice(ts.indexOf('function render(): void {'), ts.indexOf('function computeUsedIndices():'));
  assert.ok(renderBody.includes('renderExpressionStage();'), 'render() must call renderExpressionStage()');
  const fnBody = ts.slice(ts.indexOf('function renderExpressionStage(): void {'), ts.indexOf('function render(): void {'));
  for (const dep of ['formula', 'numbers', 'usedCardIndices', 'historyStack']) {
    assert.ok(fnBody.includes(dep), 'stage must read state ' + dep);
  }
  assert.ok(!fnBody.includes('solve('), 'stage must not compute/solve answers by default');
  assert.ok(!fnBody.includes('solve('), 'no solver leak');
  assert.ok(!fnBody.includes('data-i18n'), 'dynamic stage nodes must not use data-i18n');
});

test('E2-11: CSS 固定 120-160px 舞台高度、覆盖 pad auto 空白、180ms 弹簧曲线与 reduced-motion 关闭', () => {
  const css = read('src/games/24-game/styles.css');
  assert.ok(css.includes('E2-11：24 点实时算式舞台'));
  assert.ok(css.includes('flex: 0 0 156px; height: 156px; min-height: 156px; max-height: 156px;'));
  assert.ok(css.includes('flex: 0 0 120px; height: 120px; min-height: 120px; max-height: 120px;'));
  assert.ok(css.includes('margin-top: 0 !important; margin-bottom: 0 !important;'));
  assert.ok(css.includes('180ms cubic-bezier(.2,.8,.2,1)'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes('@media (max-height: 680px)'));
  assert.ok(css.includes('font-size: 15px !important;'));
  assert.ok(css.includes('color: var(--text-strong, #1e1b39) !important;'), 'formula text must override arena-t6 light color');
  assert.ok(css.includes('color: var(--text-muted, #5b6079) !important;'), 'result text must override arena-t6 translucent light color');
});

test('E2-11: HTML 保留 E1-04 的 Clear i18n 与新发牌/竞赛内联 SVG，undo 改内联 SVG 无 ⌫', () => {
  const html = read('games/24-game/index.html');
  assert.ok(html.includes('data-act="clear" data-i18n="mg.shared_clear"'));
  const undoMatch = html.match(/<button class="op-btn special" data-act="undo"[^>]*>[\s\S]*?<\/button>/);
  assert.ok(undoMatch, 'undo button found');
  assert.ok(undoMatch[0].includes('<svg'), 'undo uses inline SVG');
  assert.ok(!undoMatch[0].includes('⌫'), 'undo has no ⌫ char');
  assert.ok(!html.includes('💡 Hint</span>'), 'hint initial text has no emoji');
});

test('E2-11: package.json test 脚本包含本测试文件', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(((pkg.scripts['test:static'] || '') + ' ' + (pkg.scripts['test:behavior'] || '')).includes('tests/arena-e211-expression-stage.test.mjs'));
});
