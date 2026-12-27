import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_EXPRESSION_HISTORY,
  TWENTY_FOUR_TOLERANCE,
  createExpressionState,
  reduceExpression,
  evaluateExpression,
  previewExpressionValue,
  computeUsedCardIndices,
  buildExpressionTree,
} from '../src/games/24-game/expression-state.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function runSeq(initial, events) {
  let s = initial;
  for (const e of events) s = reduceExpression(s, e);
  return s;
}

test('E4-03 纯模块约束：expression-state.ts 不含 document. / window. / localStorage', () => {
  const src = fs.readFileSync(path.join(root, 'src/games/24-game/expression-state.ts'), 'utf8');
  assert.ok(!src.includes('document.'), 'reducer must not reference document.');
  assert.ok(!src.includes('window.'), 'reducer must not reference window.');
  assert.ok(!src.includes('localStorage'), 'reducer must not reference localStorage');
  assert.equal(TWENTY_FOUR_TOLERANCE, 0.0001);
  assert.equal(MAX_EXPRESSION_HISTORY, 64);
});

test('createExpressionState：初始状态含剩余牌、空公式、空历史与 editing 阶段', () => {
  const s = createExpressionState([8, 3, 2, 5]);
  assert.deepEqual(s.numbers, [8, 3, 2, 5]);
  assert.equal(s.formula, '');
  assert.deepEqual(s.history, []);
  assert.deepEqual(s.usedCardIndices, []);
  assert.deepEqual(s.remainingIndices, [0, 1, 2, 3]);
  assert.deepEqual(s.remainingCards, [8, 3, 2, 5]);
  assert.equal(s.phase, 'editing');
  assert.equal(s.lastResult, 'idle');
  assert.equal(s.tree, null);
  assert.equal(s.value, null);
  assert.equal(s.win, false);
});

test('纯函数性：reduceExpression 绝不修改传入 state 或其数组字段', () => {
  const s0 = createExpressionState([8, 3, 3, 2]);
  const snapshot = structuredClone(s0);
  const s1 = reduceExpression(s0, { type: 'SELECT_CARD', index: 0 });
  const snap1 = structuredClone(s1);
  const s2 = reduceExpression(s1, { type: 'SELECT_OP', op: '+' });
  const s3 = reduceExpression(s2, { type: 'UNDO' });
  assert.deepEqual(s0, snapshot);
  assert.deepEqual(s1, snap1);
  assert.notEqual(s1, s0);
  assert.notEqual(s1.history, s0.history);
  assert.equal(s3.formula, s1.formula);
});

test('纯函数确定性：相同 state 与相同事件多次调用结果完全一致', () => {
  const s0 = createExpressionState([8, 3, 8, 3]);
  const e = { type: 'SELECT_CARD', index: 1 };
  assert.deepEqual(reduceExpression(s0, e), reduceExpression(s0, e));
  const s1 = reduceExpression(s0, e);
  assert.deepEqual(reduceExpression(s1, { type: 'SUBMIT' }), reduceExpression(s1, { type: 'SUBMIT' }));
});

test('DEAL：发新牌清空公式/历史/已用牌/提交计数并拷贝牌面数组', () => {
  let s = createExpressionState([8, 3, 2, 5]);
  s = runSeq(s, [
    { type: 'SELECT_CARD', index: 0 },
    { type: 'SELECT_OP', op: '+' },
    { type: 'SELECT_CARD', index: 1 },
    { type: 'SUBMIT' },
  ]);
  assert.ok(s.history.length > 0 && s.usedCardIndices.length === 2 && s.submitCount === 1);
  const fresh = [1, 2, 3, 4];
  const d = reduceExpression(s, { type: 'DEAL', cards: fresh });
  fresh[0] = 99;
  assert.deepEqual(d.numbers, [1, 2, 3, 4]);
  assert.equal(d.formula, '');
  assert.deepEqual(d.history, []);
  assert.deepEqual(d.usedCardIndices, []);
  assert.deepEqual(d.remainingIndices, [0, 1, 2, 3]);
  assert.equal(d.phase, 'editing');
  assert.equal(d.submitCount, 0);
});

test('SELECT_CARD：按 index 选牌追加真实牌值并标记已用下标与剩余牌', () => {
  const s = reduceExpression(createExpressionState([13, 11, 2, 5]), { type: 'SELECT_CARD', index: 0 });
  assert.equal(s.formula, '13');
  assert.equal(s.lastCardIndex, 0);
  assert.deepEqual(s.usedCardIndices, [0]);
  assert.deepEqual(s.remainingIndices, [1, 2, 3]);
  assert.deepEqual(s.remainingCards, [11, 2, 5]);
});

test('SELECT_CARD：按 value 选牌自动匹配首个未用槽位', () => {
  const s = reduceExpression(createExpressionState([7, 9, 7, 2]), { type: 'SELECT_CARD', value: 7 });
  assert.equal(s.formula, '7');
  assert.deepEqual(s.usedCardIndices, [0]);
  assert.equal(s.lastCardIndex, 0);
});

test('SELECT_CARD：已用槽位重复选择被忽略并返回原引用', () => {
  const s1 = reduceExpression(createExpressionState([4, 4, 8, 3]), { type: 'SELECT_CARD', index: 0 });
  const s2 = reduceExpression(s1, { type: 'SELECT_CARD', index: 0 });
  assert.equal(s2, s1);
  assert.equal(s2.formula, '4');
});

test('SELECT_CARD：越界、负数与非整数 index 全部忽略', () => {
  const s0 = createExpressionState([4, 5, 6, 7]);
  assert.equal(reduceExpression(s0, { type: 'SELECT_CARD', index: -1 }), s0);
  assert.equal(reduceExpression(s0, { type: 'SELECT_CARD', index: 4 }), s0);
  assert.equal(reduceExpression(s0, { type: 'SELECT_CARD', index: 1.5 }), s0);
  assert.equal(reduceExpression(s0, { type: 'SELECT_CARD', index: NaN }), s0);
});

test('SELECT_CARD：连点数字自动补加号，避免拼成多位数', () => {
  const s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'SELECT_CARD', index: 0 },
    { type: 'SELECT_CARD', index: 1 },
    { type: 'SELECT_CARD', index: 2 },
  ]);
  assert.equal(s.formula, '8+3+2');
  assert.deepEqual(s.usedCardIndices, [0, 1, 2]);
  assert.equal(s.value, 13);
});

test('SELECT_CARD：相同数值多张牌按多重集逐张消耗（沿用原首个匹配槽位标灰规则）', () => {
  let s = createExpressionState([4, 4, 8, 3]);
  s = reduceExpression(s, { type: 'SELECT_CARD', index: 1 });
  assert.equal(s.formula, '4');
  assert.deepEqual(s.usedCardIndices, [0]);
  // 与原 computeUsedIndices 一致：已标灰的槽位 0 拒绝再点，未标灰的槽位 1 可再点一次消耗第二张 4
  assert.equal(reduceExpression(s, { type: 'SELECT_CARD', index: 0 }), s);
  s = reduceExpression(s, { type: 'SELECT_CARD', index: 1 });
  assert.equal(s.formula, '4+4');
  assert.deepEqual(s.usedCardIndices, [0, 1]);
  assert.deepEqual(s.remainingIndices, [2, 3]);
  assert.equal(reduceExpression(s, { type: 'SELECT_CARD', value: 4 }), s);
});

test('SELECT_CARD：在闭括号 ) 之后选牌也自动补加号', () => {
  const s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'PAREN_OPEN' },
    { type: 'SELECT_CARD', index: 0 },
    { type: 'PAREN_CLOSE' },
    { type: 'SELECT_CARD', index: 1 },
  ]);
  assert.equal(s.formula, '(8)+3');
});

test('SELECT_OP：正常追加四则运算符', () => {
  let s = reduceExpression(createExpressionState([8, 3, 2, 5]), { type: 'SELECT_CARD', index: 0 });
  for (const op of ['+', '-', '*', '/']) {
    const n = reduceExpression(s, { type: 'SELECT_OP', op });
    assert.equal(n.formula, '8' + op);
    s = reduceExpression(n, { type: 'UNDO' });
  }
});

test('SELECT_OP：空公式或左括号后忽略运算符且不压入历史栈', () => {
  const s0 = createExpressionState([8, 3, 2, 5]);
  assert.equal(reduceExpression(s0, { type: 'SELECT_OP', op: '+' }), s0);
  const paren = reduceExpression(s0, { type: 'PAREN_OPEN' });
  assert.equal(reduceExpression(paren, { type: 'SELECT_OP', op: '-' }), paren);
});

test('SELECT_OP：连续点运算符替换末尾运算符而不是累加', () => {
  const s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'SELECT_CARD', index: 0 },
    { type: 'SELECT_OP', op: '+' },
    { type: 'SELECT_OP', op: '*' },
    { type: 'SELECT_OP', op: '/' },
  ]);
  assert.equal(s.formula, '8/');
  assert.equal(s.history.length, 4);
});

test('SELECT_OP：非法运算符字符串忽略', () => {
  const s1 = reduceExpression(createExpressionState([8, 3, 2, 5]), { type: 'SELECT_CARD', index: 0 });
  assert.equal(reduceExpression(s1, { type: 'SELECT_OP', op: '^' }), s1);
  assert.equal(reduceExpression(s1, { type: 'SELECT_OP', op: '' }), s1);
});

test('SELECT_OP 与 PAREN_OPEN 兼容左括号事件并自动补乘号', () => {
  let s = reduceExpression(createExpressionState([3, 4, 5, 2]), { type: 'SELECT_CARD', index: 0 });
  s = reduceExpression(s, { type: 'SELECT_OP', op: '(' });
  assert.equal(s.formula, '3*(');
  s = reduceExpression(s, { type: 'SELECT_CARD', index: 1 });
  s = reduceExpression(s, { type: 'SELECT_OP', op: ')' });
  assert.equal(s.formula, '3*(4)');
});

test('PAREN_CLOSE：括号配平与尾字符校验（乱闭合/尾运算符拒绝）', () => {
  const s0 = createExpressionState([8, 3, 2, 5]);
  assert.equal(reduceExpression(s0, { type: 'PAREN_CLOSE' }), s0);
  const tailOp = runSeq(s0, [{ type: 'SELECT_CARD', index: 0 }, { type: 'SELECT_OP', op: '+' }, { type: 'PAREN_OPEN' }]);
  assert.equal(reduceExpression(tailOp, { type: 'PAREN_CLOSE' }), tailOp);
  const ok = reduceExpression(tailOp, { type: 'SELECT_CARD', index: 1 });
  const closed = reduceExpression(ok, { type: 'PAREN_CLOSE' });
  assert.equal(closed.formula, '8+(3)');
});

test('PAREN_CLOSE：完整闭合流程只闭合已打开括号', () => {
  const s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'PAREN_OPEN' },
    { type: 'SELECT_CARD', index: 0 },
    { type: 'PAREN_OPEN' },
    { type: 'SELECT_CARD', index: 1 },
    { type: 'PAREN_CLOSE' },
    { type: 'PAREN_CLOSE' },
    { type: 'PAREN_CLOSE' },
  ]);
  assert.equal(s.formula, '(8*(3))');
});

test('UNDO：撤销一步恢复上一公式并回退已用牌与阶段', () => {
  let s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'SELECT_CARD', index: 0 },
    { type: 'SELECT_OP', op: '+' },
    { type: 'SELECT_CARD', index: 1 },
  ]);
  assert.equal(s.formula, '8+3');
  s = reduceExpression(s, { type: 'UNDO' });
  assert.equal(s.formula, '8+');
  assert.deepEqual(s.usedCardIndices, [0]);
  assert.equal(s.history.length, 2);
  s = reduceExpression(s, { type: 'UNDO' });
  s = reduceExpression(s, { type: 'UNDO' });
  assert.equal(s.formula, '');
  assert.deepEqual(s.usedCardIndices, []);
});

test('UNDO：空历史栈时原样返回 state', () => {
  const s0 = createExpressionState([8, 3, 2, 5]);
  assert.equal(reduceExpression(s0, { type: 'UNDO' }), s0);
});

test('历史栈上限 cap 64：溢出丢弃最旧记录且 64 次撤销后安全清空', () => {
  let s = reduceExpression(createExpressionState([8, 3, 2, 5]), { type: 'SELECT_CARD', index: 0 });
  for (let i = 0; i < 80; i++) {
    s = reduceExpression(s, { type: 'SELECT_OP', op: i % 2 === 0 ? '+' : '*' });
  }
  assert.equal(s.history.length, 64);
  for (let i = 0; i < 64; i++) s = reduceExpression(s, { type: 'UNDO' });
  assert.equal(s.history.length, 0);
  assert.equal(reduceExpression(s, { type: 'UNDO' }), s);
});

test('CLEAR：清空公式、历史与选牌状态并恢复全部剩余牌', () => {
  let s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'SELECT_CARD', index: 0 },
    { type: 'SELECT_CARD', index: 1 },
    { type: 'SUBMIT' },
  ]);
  s = reduceExpression(s, { type: 'CLEAR' });
  assert.equal(s.formula, '');
  assert.deepEqual(s.history, []);
  assert.deepEqual(s.usedCardIndices, []);
  assert.deepEqual(s.remainingCards, [8, 3, 2, 5]);
  assert.equal(s.value, null);
  assert.equal(s.is24, false);
  assert.equal(s.win, false);
  assert.equal(s.phase, 'editing');
});

test('除零（子集牌 8/(3-3)）：SUBMIT 不抛异常、不产出 Infinity 且判为除零', () => {
  let s = createExpressionState([8, 3, 3, 8]);
  for (const ch of ['8', '/', '(', '3', '-', '3', ')']) {
    if ('+-*/'.includes(ch)) s = reduceExpression(s, { type: 'SELECT_OP', op: ch });
    else if (ch === '(') s = reduceExpression(s, { type: 'PAREN_OPEN' });
    else if (ch === ')') s = reduceExpression(s, { type: 'PAREN_CLOSE' });
    else s = reduceExpression(s, { type: 'SELECT_CARD', value: Number(ch) });
  }
  assert.equal(s.formula, '8/(3-3)');
  const sub = reduceExpression(s, { type: 'SUBMIT' });
  assert.equal(sub.lastResult, 'division-by-zero');
  assert.equal(sub.value, null);
  assert.equal(sub.is24, false);
  assert.equal(sub.win, false);
  assert.equal(sub.phase, 'editing');
});

test('除零（全 4 张牌 3*1/(3-3)）：即使牌数匹配，非有限结果也不算通关', () => {
  const ev = evaluateExpression([3, 3, 3, 1], '3*1/(3-3)');
  assert.equal(ev.isComplete, true);
  assert.equal(ev.usesAllCards, true);
  assert.equal(ev.nonFinite, true);
  assert.equal(ev.value, null);
  assert.equal(ev.win, false);
  assert.equal(ev.status, 'division-by-zero');
});

test('负数：中间负值与最终负结果均可求值且不误判为 24', () => {
  let s = createExpressionState([5, 1, 2, 3]);
  for (const v of [5, 1, 2, 3]) {
    if (s.formula && v !== 5) s = reduceExpression(s, { type: 'SELECT_OP', op: '-' });
    s = reduceExpression(s, { type: 'SELECT_CARD', value: v });
  }
  assert.equal(s.formula, '5-1-2-3');
  const sub = reduceExpression(s, { type: 'SUBMIT' });
  assert.equal(sub.value, -1);
  assert.equal(sub.win, false);
  assert.equal(sub.is24, false);
  assert.equal(sub.lastResult, 'off-target');

  const partial = evaluateExpression([5, 1, 2, 3], '(1-5)');
  assert.equal(partial.value, -4);
  assert.equal(partial.usesAllCards, false);
  assert.equal(partial.status, 'missing-cards');
});

test('分数精度与容差：8/(3-8/3) 浮点循环小数在 1e-4 容差内判通关', () => {
  const ev = evaluateExpression([3, 3, 8, 8], '8/(3-8/3)');
  assert.ok(ev.value !== null && Math.abs(ev.value - 24) < 0.0001);
  assert.ok(ev.value !== 24, '该分数算式在 IEEE754 下存在微小浮点尾差');
  assert.equal(ev.is24, true);
  assert.equal(ev.win, true);
  assert.equal(ev.usesAllCards, true);
});

test('previewExpressionValue：尾运算符、未写完括号或除零时预览为 null', () => {
  assert.equal(previewExpressionValue('8+'), null);
  assert.equal(previewExpressionValue('(8+3'), null);
  assert.equal(previewExpressionValue('1/0'), null);
  assert.equal(previewExpressionValue('0/0'), null);
  assert.ok(Math.abs(previewExpressionValue('8/3') - 8 / 3) < 1e-12);
  assert.equal(previewExpressionValue('(8-2)'), 6);
});

test('通关全流程：3,3,8,8 经典题从选牌到 SUBMIT 后进入 solved 阶段', () => {
  const s0 = createExpressionState([3, 3, 8, 8]);
  const sEdit = runSeq(s0, [
    { type: 'SELECT_CARD', index: 2 },
    { type: 'SELECT_OP', op: '/' },
    { type: 'PAREN_OPEN' },
    { type: 'SELECT_CARD', index: 0 },
    { type: 'SELECT_OP', op: '-' },
    { type: 'SELECT_CARD', index: 3 },
    { type: 'SELECT_OP', op: '/' },
    { type: 'SELECT_CARD', index: 1 },
    { type: 'PAREN_CLOSE' },
  ]);
  assert.equal(sEdit.formula, '8/(3-8/3)');
  assert.equal(sEdit.phase, 'editing');
  assert.deepEqual(sEdit.usedCardIndices, [0, 1, 2, 3]);
  assert.deepEqual(sEdit.remainingCards, []);

  const won = reduceExpression(sEdit, { type: 'SUBMIT' });
  assert.equal(won.phase, 'solved');
  assert.equal(won.win, true);
  assert.equal(won.is24, true);
  assert.equal(won.lastResult, 'win');
  assert.equal(won.submitCount, 1);
});

test('严格 24 判定：结果等于 24 但未用完全部牌不算通关', () => {
  let s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'SELECT_CARD', index: 0 },
    { type: 'SELECT_OP', op: '*' },
    { type: 'SELECT_CARD', index: 1 },
  ]);
  s = reduceExpression(s, { type: 'SUBMIT' });
  assert.equal(s.value, 24);
  assert.equal(s.is24, true, '数值本身等于 24');
  assert.equal(s.win, false, '缺少剩余两张牌，win 必须为 false');
  assert.equal(s.lastResult, 'missing-cards');
  assert.equal(s.phase, 'editing');
});

test('严格 24 判定：重复用牌凑出 24 被拒绝', () => {
  const ev = evaluateExpression([8, 3, 2, 5], '8*3+5-5');
  assert.equal(ev.isComplete, true);
  assert.equal(ev.value, 24);
  assert.equal(ev.usesAllCards, false);
  assert.equal(ev.win, false);
  assert.equal(ev.status, 'missing-cards');
});

test('未知牌值：公式含不属于牌面的数字时 SUBMIT 返回 unknown-card', () => {
  let s = reduceExpression(createExpressionState([8, 3, 2, 5]), { type: 'SELECT_CARD', value: 999 });
  s = reduceExpression(s, { type: 'SUBMIT' });
  assert.equal(s.lastResult, 'unknown-card');
  assert.equal(s.win, false);
  assert.equal(s.phase, 'editing');
});

test('残缺表达式：SUBMIT 返回 incomplete，空公式返回 idle 而非误通关', () => {
  let s = runSeq(createExpressionState([8, 3, 2, 5]), [
    { type: 'PAREN_OPEN' },
    { type: 'SELECT_CARD', index: 0 },
  ]);
  s = reduceExpression(s, { type: 'SUBMIT' });
  assert.equal(s.lastResult, 'incomplete');
  assert.equal(s.value, null);
  const emptySub = reduceExpression(createExpressionState([8, 3, 2, 5]), { type: 'SUBMIT' });
  assert.equal(emptySub.lastResult, 'idle');
  assert.equal(emptySub.win, false);
  assert.equal(isCompleteEmptyFormula(), false);
});

function isCompleteEmptyFormula() {
  return evaluateExpression([1, 2, 3, 4], '').isComplete;
}

test('表达式树 AST：优先级与嵌套结构正确，残缺式返回 null', () => {
  const t1 = buildExpressionTree('8*(3+1)');
  assert.ok(t1 && t1.kind === 'binary' && t1.op === '*');
  assert.deepEqual(t1.left, { kind: 'num', value: 8 });
  assert.ok(t1.right.kind === 'binary' && t1.right.op === '+');

  const t2 = buildExpressionTree('8/(3-8/3)');
  assert.ok(t2 && t2.kind === 'binary' && t2.op === '/');
  assert.ok(t2.right.kind === 'binary' && t2.right.op === '-');
  assert.ok(t2.right.right.kind === 'binary' && t2.right.right.op === '/');

  assert.equal(buildExpressionTree('8+('), null);
  assert.equal(buildExpressionTree('8*'), null);
  assert.equal(buildExpressionTree(''), null);

  const s = reduceExpression(createExpressionState([8, 3, 1, 2]), { type: 'SELECT_CARD', index: 0 });
  assert.deepEqual(s.tree, { kind: 'num', value: 8 });
});

test('computeUsedCardIndices：与多重集分配一致且不受运算符干扰', () => {
  assert.deepEqual(computeUsedCardIndices([3, 3, 8, 8], '8/(3-8/3)'), [0, 1, 2, 3]);
  assert.deepEqual(computeUsedCardIndices([4, 4, 2, 6], '4+2'), [0, 2]);
  assert.deepEqual(computeUsedCardIndices([4, 4, 2, 6], ''), []);
});

test('REVEAL：揭晓答案后锁定一切编辑事件，DEAL 新牌后解锁', () => {
  let s = reduceExpression(createExpressionState([8, 3, 2, 5]), { type: 'SELECT_CARD', index: 0 });
  s = reduceExpression(s, { type: 'REVEAL' });
  assert.equal(s.phase, 'revealed');
  assert.equal(s.formula, '');
  assert.equal(reduceExpression(s, { type: 'SELECT_CARD', index: 1 }), s);
  assert.equal(reduceExpression(s, { type: 'SELECT_OP', op: '+' }), s);
  assert.equal(reduceExpression(s, { type: 'UNDO' }), s);
  assert.equal(reduceExpression(s, { type: 'CLEAR' }), s);

  const d = reduceExpression(s, { type: 'DEAL', cards: [1, 2, 3, 4] });
  assert.equal(d.phase, 'editing');
  const picked = reduceExpression(d, { type: 'SELECT_CARD', index: 0 });
  assert.equal(picked.formula, '1');
});

test('状态隔离：多次独立 reducer 链互不污染，撤销后求解仍可再次通关', () => {
  const base = createExpressionState([3, 3, 8, 8]);
  const a = reduceExpression(base, { type: 'SELECT_CARD', index: 0 });
  const b = reduceExpression(base, { type: 'SELECT_CARD', index: 2 });
  assert.equal(a.formula, '3');
  assert.equal(b.formula, '8');
  assert.equal(base.formula, '');

  const won1 = runSeq(base, [
    { type: 'SELECT_CARD', value: 8 },
    { type: 'SELECT_OP', op: '/' },
    { type: 'PAREN_OPEN' },
    { type: 'SELECT_CARD', value: 3 },
    { type: 'SELECT_OP', op: '-' },
    { type: 'SELECT_CARD', value: 8 },
    { type: 'SELECT_OP', op: '/' },
    { type: 'SELECT_CARD', value: 3 },
    { type: 'PAREN_CLOSE' },
    { type: 'SUBMIT' },
  ]);
  assert.equal(won1.phase, 'solved');
  const undone = reduceExpression(won1, { type: 'UNDO' });
  assert.equal(undone.phase, 'editing');
  assert.equal(undone.win, false);
  assert.equal(undone.formula, '8/(3-8/3');
  // undo 回退到 PAREN_CLOSE 之前（即 '8/(3-8/3'），补一个 ')' 后重新 SUBMIT 仍应通关
  const wonAgain = reduceExpression(reduceExpression(undone, { type: 'PAREN_CLOSE' }), { type: 'SUBMIT' });
  assert.equal(wonAgain.win, true);
  assert.equal(wonAgain.phase, 'solved');
});
