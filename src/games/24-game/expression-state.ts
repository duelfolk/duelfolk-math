/**
 * E4-03 · 24 点纯表达式状态机（零 DOM、零浏览器全局、零可变模块状态）。
 *
 * 只依赖同目录纯函数引擎 engine.ts（normalize24 / isCompleteExpr / safeEval），
 * 可在浏览器、Vite 构建与 `node --experimental-strip-types --test` 中直接运行。
 *
 * 事件：
 *   DEAL / SELECT_CARD / SELECT_OP / PAREN_OPEN / PAREN_CLOSE / UNDO / CLEAR / SUBMIT / REVEAL
 * 状态：
 *   numbers（牌面）、formula（公式串）、history（撤销栈，cap 64）、
 *   usedCardIndices / remainingIndices / remainingCards（已用与剩余牌）、
 *   tree（表达式语法树 AST，残缺式为 null）、value / is24 / win、
 *   phase（editing / solved / revealed）、lastResult（最近一次 SUBMIT 结论）。
 */

import { isCompleteExpr, normalize24, safeEval } from './engine.ts';

export const MAX_EXPRESSION_HISTORY = 64;
export const TWENTY_FOUR_TOLERANCE = 0.0001;

export type ExpressionPhase = 'editing' | 'solved' | 'revealed';

export type SubmitStatus =
  | 'idle'
  | 'incomplete'
  | 'unknown-card'
  | 'missing-cards'
  | 'division-by-zero'
  | 'win'
  | 'off-target';

export type ExpressionEvent =
  | { type: 'DEAL'; cards: number[] }
  | { type: 'SELECT_CARD'; index?: number; value?: number }
  | { type: 'SELECT_OP'; op: string }
  | { type: 'PAREN_OPEN' }
  | { type: 'PAREN_CLOSE' }
  | { type: 'UNDO' }
  | { type: 'CLEAR' }
  | { type: 'SUBMIT' }
  | { type: 'REVEAL' };

export type ExprTreeNode =
  | { kind: 'num'; value: number }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/'; left: ExprTreeNode; right: ExprTreeNode };

export interface ExpressionEvaluation {
  normalized: string;
  values: number[];
  isComplete: boolean;
  unknownValues: number[];
  usesAllCards: boolean;
  value: number | null;
  nonFinite: boolean;
  is24: boolean;
  win: boolean;
  status: SubmitStatus;
}

export interface ExpressionState {
  numbers: number[];
  formula: string;
  history: string[];
  usedCardIndices: number[];
  remainingIndices: number[];
  remainingCards: number[];
  phase: ExpressionPhase;
  value: number | null;
  is24: boolean;
  win: boolean;
  lastResult: SubmitStatus;
  tree: ExprTreeNode | null;
  lastCardIndex: number | null;
  submitCount: number;
}

export const endsWithDigit = (s: string): boolean => /\d$/.test(s);
export const endsWithOp = (s: string): boolean => /[+\-*/]$/.test(s);

/** 与页面原 computeUsedIndices 完全同源的「已用牌下标」计算（多重集分配）。 */
export function computeUsedCardIndices(numbers: readonly number[], formula: string): number[] {
  const runs = (normalize24(formula).match(/[0-9]+/g) || []).map(Number);
  const need: Record<number, number> = {};
  for (const n of runs) {
    if (Number.isNaN(n)) continue;
    need[n] = (need[n] || 0) + 1;
  }
  const out: number[] = [];
  for (let i = 0; i < numbers.length; i++) {
    const n = numbers[i];
    if ((need[n] || 0) > 0) {
      out.push(i);
      need[n]--;
    }
  }
  return out;
}

function multisetUsesAll(numbers: readonly number[], values: readonly number[]): boolean {
  if (values.length !== numbers.length) return false;
  const uniq = Array.from(new Set(numbers));
  for (const n of uniq) {
    const need = numbers.filter((x) => x === n).length;
    const got = values.filter((x) => x === n).length;
    if (got !== need) return false;
  }
  // 额外非牌面数字（如小数被拆开的片段）也不允许
  return values.every((v) => numbers.includes(v));
}

/** 纯求值与判题：统一复用 engine.safeEval / normalize24 / isCompleteExpr，容差 1e-4。 */
export function evaluateExpression(numbers: readonly number[], rawFormula: string): ExpressionEvaluation {
  const f = normalize24(rawFormula || '');
  const values = (f.match(/[0-9]+/g) || []).map(Number);
  const unknownValues: number[] = [];
  for (const v of values) {
    if (numbers.indexOf(v) === -1 && unknownValues.indexOf(v) === -1) unknownValues.push(v);
  }
  const isComplete = f.length > 0 && isCompleteExpr(f);
  const usesAllCards = unknownValues.length === 0 && multisetUsesAll(numbers, values);

  let value: number | null = null;
  let nonFinite = false;
  if (isComplete) {
    try {
      const r = safeEval(f);
      if (typeof r === 'number' && Number.isFinite(r)) value = r;
      else nonFinite = true;
    } catch {
      nonFinite = true;
    }
  }

  const is24 = value !== null && Math.abs(value - 24) < TWENTY_FOUR_TOLERANCE;
  const win = is24 && usesAllCards;

  let status: SubmitStatus = 'idle';
  if (rawFormula && rawFormula.length > 0) {
    if (unknownValues.length > 0) status = 'unknown-card';
    else if (!isComplete) status = 'incomplete';
    else if (nonFinite) status = 'division-by-zero';
    else if (!usesAllCards) status = 'missing-cards';
    else if (win) status = 'win';
    else status = 'off-target';
  }

  return { normalized: f, values, isComplete, unknownValues, usesAllCards, value, nonFinite, is24, win, status };
}

/** 实时预览值：仅当末尾为完整数字/闭括号时求值（除零或非有限值返回 null）。 */
export function previewExpressionValue(formula: string): number | null {
  const f = normalize24(formula || '');
  if (!f || !endsWithDigit(f) && !f.endsWith(')')) return null;
  try {
    const r = safeEval(f);
    return typeof r === 'number' && Number.isFinite(r) ? r : null;
  } catch {
    return null;
  }
}

/** 把完整公式解析为表达式树 AST；公式残缺（未闭合括号 / 尾运算符等）时返回 null。 */
export function buildExpressionTree(formula: string): ExprTreeNode | null {
  const s = normalize24(formula || '').replace(/\s+/g, '');
  if (!s) return null;
  let p = 0;

  function parseFactor(): ExprTreeNode | null {
    const ch = s[p];
    if (ch === '-' || ch === '+') {
      p++;
      const sub = parseFactor();
      if (!sub) return null;
      return ch === '-' ? { kind: 'binary', op: '-', left: { kind: 'num', value: 0 }, right: sub } : sub;
    }
    if (ch === '(') {
      p++;
      const inner = parseExpr();
      if (!inner || s[p] !== ')') return null;
      p++;
      return inner;
    }
    const st = p;
    while (p < s.length && s[p] >= '0' && s[p] <= '9') p++;
    if (p === st) return null;
    return { kind: 'num', value: Number(s.slice(st, p)) };
  }

  function parseTerm(): ExprTreeNode | null {
    let left = parseFactor();
    if (!left) return null;
    while (s[p] === '*' || s[p] === '/') {
      const op = s[p++] as '*' | '/';
      const right = parseFactor();
      if (!right) return null;
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  function parseExpr(): ExprTreeNode | null {
    let left = parseTerm();
    if (!left) return null;
    while (s[p] === '+' || s[p] === '-') {
      const op = s[p++] as '+' | '-';
      const right = parseTerm();
      if (!right) return null;
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  const root = parseExpr();
  return root && p === s.length ? root : null;
}

export function createExpressionState(cards: readonly number[] = []): ExpressionState {
  const numbers = cards.slice();
  return {
    numbers,
    formula: '',
    history: [],
    usedCardIndices: [],
    remainingIndices: numbers.map((_, i) => i),
    remainingCards: numbers.slice(),
    phase: 'editing',
    value: null,
    is24: false,
    win: false,
    lastResult: 'idle',
    tree: null,
    lastCardIndex: null,
    submitCount: 0,
  };
}

function rebuildDerived(state: ExpressionState): ExpressionState {
  const numbers = state.numbers.slice();
  const used = computeUsedCardIndices(numbers, state.formula);
  const usedSet = new Set(used);
  const remainingIndices: number[] = [];
  for (let i = 0; i < numbers.length; i++) if (!usedSet.has(i)) remainingIndices.push(i);
  const pv = previewExpressionValue(state.formula);
  return {
    numbers,
    formula: state.formula,
    history: state.history.slice(),
    usedCardIndices: used,
    remainingIndices,
    remainingCards: remainingIndices.map((i) => numbers[i]),
    phase: state.phase,
    value: pv,
    is24: pv !== null && Math.abs(pv - 24) < TWENTY_FOUR_TOLERANCE,
    win: false,
    lastResult: state.lastResult,
    tree: buildExpressionTree(state.formula),
    lastCardIndex: state.lastCardIndex,
    submitCount: state.submitCount,
  };
}

function pushFormula(state: ExpressionState, nextFormula: string, lastCardIndex: number | null): ExpressionState {
  const history = state.history.concat([state.formula]);
  if (history.length > MAX_EXPRESSION_HISTORY) history.shift();
  const base: ExpressionState = {
    ...state,
    formula: nextFormula,
    history,
    lastResult: 'idle',
    lastCardIndex,
  };
  const next = rebuildDerived(base);
  // 输入变化即回到编辑阶段（除非已揭晓锁牌）
  next.phase = state.phase === 'revealed' ? 'revealed' : 'editing';
  return next;
}

function applySelectOp(state: ExpressionState, op: string): ExpressionState {
  if (op === '(') return reduceExpression(state, { type: 'PAREN_OPEN' });
  if (op === ')') return reduceExpression(state, { type: 'PAREN_CLOSE' });
  if (op.length !== 1 || !'+-*/'.includes(op)) return state;
  const f = state.formula;
  if (!f || f.endsWith('(')) return state;
  if (endsWithOp(f)) return pushFormula(state, f.slice(0, -1) + op, state.lastCardIndex);
  return pushFormula(state, f + op, state.lastCardIndex);
}

function applyParenOpen(state: ExpressionState): ExpressionState {
  const f = state.formula;
  if (endsWithDigit(f) || f.endsWith(')')) return pushFormula(state, f + '*(', state.lastCardIndex);
  return pushFormula(state, f + '(', state.lastCardIndex);
}

function applyParenClose(state: ExpressionState): ExpressionState {
  const f = state.formula;
  const opens = (f.match(/\(/g) || []).length;
  const closes = (f.match(/\)/g) || []).length;
  if (opens <= closes) return state;
  if (endsWithDigit(f) || f.endsWith(')')) return pushFormula(state, f + ')', state.lastCardIndex);
  return state;
}

function applySelectCard(state: ExpressionState, index?: number, value?: number): ExpressionState {
  const usedSet = new Set(state.usedCardIndices);
  let targetIdx = -1;
  let cardVal: number | null = null;

  if (typeof index === 'number') {
    if (!Number.isInteger(index) || index < 0 || index >= state.numbers.length) return state;
    if (usedSet.has(index)) return state;
    targetIdx = index;
    cardVal = state.numbers[index];
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    targetIdx = state.numbers.findIndex((n, i) => n === value && !usedSet.has(i));
    cardVal = value;
    // 若牌面确实有该值但所有对应槽位都已用掉，忽略重复选牌
    if (targetIdx < 0 && state.numbers.includes(value)) return state;
  } else {
    return state;
  }

  const insert = endsWithDigit(state.formula) || state.formula.endsWith(')')
    ? '+' + String(cardVal)
    : String(cardVal);
  return pushFormula(state, state.formula + insert, targetIdx);
}

/** 纯 reducer：所有分支均不修改传入 state，忽略无效事件时返回原引用。 */
export function reduceExpression(state: ExpressionState, event: ExpressionEvent): ExpressionState {
  switch (event.type) {
    case 'DEAL':
      return createExpressionState(event.cards || []);

    case 'SELECT_CARD':
      if (state.phase === 'revealed') return state;
      return applySelectCard(state, event.index, event.value);

    case 'SELECT_OP':
      if (state.phase === 'revealed') return state;
      return applySelectOp(state, event.op);

    case 'PAREN_OPEN':
      if (state.phase === 'revealed') return state;
      return applyParenOpen(state);

    case 'PAREN_CLOSE':
      if (state.phase === 'revealed') return state;
      return applyParenClose(state);

    case 'UNDO': {
      if (state.phase === 'revealed' || state.history.length === 0) return state;
      const history = state.history.slice(0, -1);
      const formula = state.history[state.history.length - 1];
      const next = rebuildDerived({ ...state, formula, history, lastResult: 'idle' });
      next.phase = 'editing';
      return next;
    }

    case 'CLEAR': {
      if (state.phase === 'revealed') return state;
      const next = rebuildDerived({ ...state, formula: '', history: [], lastResult: 'idle', lastCardIndex: null });
      next.phase = 'editing';
      return next;
    }

    case 'SUBMIT': {
      const ev = evaluateExpression(state.numbers, state.formula);
      return {
        ...state,
        numbers: state.numbers.slice(),
        history: state.history.slice(),
        usedCardIndices: state.usedCardIndices.slice(),
        remainingIndices: state.remainingIndices.slice(),
        remainingCards: state.remainingCards.slice(),
        phase: ev.win ? 'solved' : state.phase === 'solved' ? 'editing' : state.phase,
        value: ev.value,
        is24: ev.is24,
        win: ev.win,
        lastResult: ev.status,
        tree: buildExpressionTree(state.formula),
        submitCount: state.submitCount + 1,
      };
    }

    case 'REVEAL': {
      const next = rebuildDerived({ ...state, formula: '', history: [], lastResult: 'idle', lastCardIndex: null });
      next.phase = 'revealed';
      next.value = null;
      next.is24 = false;
      next.win = false;
      return next;
    }

    default:
      return state;
  }
}
