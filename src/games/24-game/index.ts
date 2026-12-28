import { initTheme } from '../../theme';
/**
 * 24 点游戏 · UI 编排主入口（E4-03 瘦身）
 * 分层：
 *   engine.ts             数学纯函数
 *   expression-state.ts   纯表达式状态 reducer（选牌/运算符/撤销/清除/发牌/提交）
 *   render.ts             纯 HTML 构建器与展示格式化
 *   solo-loop.ts          每日挑战与限时练习模式循环
 *   competition-ui.ts     竞赛大厅、房间、聊天、档案与赛果 UI
 *   competition.ts        联机协议与竞赛状态（未改动）
 * 本文件只负责 DOM 挂载、模式编排、本地统计与事件绑定（统一 addEventListener）。
 */

import '@tri-sites/design-system/styles';
import '../../styles/game-shell.css';
// 24-game 公式区需要严格等宽对齐（formula / race-row / db-clock 等），保留 JetBrains Mono
import '@tri-sites/design-system/styles/mono';
import '../_shared/game-shell-stage.css';
import './styles.css';
import '../_shared/arena-skin.css';
import './arena.css';
import './social.css';
import { initArenaMatchHud } from '../_shared/arena-match-hud';
import { initI18n, mountHeader, toast } from '@tri-sites/design-system';
import { countSolutions, generate24Puzzle, normalize24, safeEval, solve, type Difficulty } from './engine';
import { Competition, isProdEnv } from './competition';
import { initShareBindings } from './share';
import { i18nT, onI18nChange } from '../_shared/i18n-t';
import { playSfx, sfxOn, setSfx, unlockSfx } from '../../shared/sfx';
import { emitArenaFeedback } from '../../shared/arena-feedback';
import { labelSoundButton } from '../_shared/match-sound';
import {
  computeUsedCardIndices,
  createExpressionState,
  endsWithOp,
  evaluateExpression,
  reduceExpression,
  type ExpressionEvent,
  type ExpressionState,
} from './expression-state';
import {
  battleBannerHtml,
  buildCardsHtml,
  buildFormulaHtml,
  buildSideHtml,
  chatDockHtml,
  fmtClock,
  hintStep,
  prettyFormula,
  resultModalHtml,
  trimNum,
} from './render';
import { createSoloLoop } from './solo-loop';
import { createCompetitionUi } from './competition-ui';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

initI18n();
mountHeader(($('header') as HTMLElement | null) ?? document.createElement('div'), {
  brandName: 'NumeriDuel',
  brandSub: '24 · Card Table',
  brandSubKey: 'mg.brand_sub_24',
  mark: '24',
  nav: [
    { labelKey: 'nav.home', href: '/' },
    { labelKey: 'nav.games', href: '/games/24-game/' },
  ],
});

/* ===================== 状态 ===================== */
let difficulty: Difficulty = (localStorage.getItem('24_diff') as Difficulty) || 'standard';
let numbers: number[] = [];
let formula = '';
let historyStack: string[] = [];
const usedCardIndices = new Set<number>();
let exprState: ExpressionState = createExpressionState([]);
let timer = 0;
let interval: number | null = null;
let scores = { solved: 0, skipped: 0 };
let combo = 0;
let mode = 'practice';

const cardsEl = $('cards')!;
const formulaEl = $('formula')!;
const resultEl = $('result')!;
const sideEl = $('side')!;

/* ===================== 本地统计 ===================== */
function loadScores(): void {
  try {
    scores = JSON.parse(localStorage.getItem('twentyfour_scores') || '{"solved":0,"skipped":0}');
  } catch {
    scores = { solved: 0, skipped: 0 };
  }
}
const saveScores = () => {
  try { localStorage.setItem('twentyfour_scores', JSON.stringify(scores)); } catch {}
};
const loadCombo = () => (combo = parseInt(localStorage.getItem('twentyfour_combo') || '0', 10) || 0);
const saveCombo = () => {
  try { localStorage.setItem('twentyfour_combo', String(combo)); } catch {}
};
function refreshTop(): void {
  const s = $('stSolved');
  const c = $('stCombo');
  if (s) s.textContent = String(scores.solved);
  if (c) c.textContent = String(combo);
}

/** 把 reducer 产出的纯状态同步到视图读取的模块绑定（不反解析 DOM）。 */
function syncExprFromState(next: ExpressionState): void {
  exprState = next;
  numbers = next.numbers.slice();
  formula = next.formula;
  historyStack = next.history.slice();
  computeUsedIndices();
}

function dispatchExpr(event: ExpressionEvent): ExpressionState {
  const next = reduceExpression(exprState, event);
  syncExprFromState(next);
  return next;
}

function resetExpression(cards?: number[]): void {
  const base = cards ? cards.slice() : numbers.slice();
  dispatchExpr({ type: 'DEAL', cards: base });
}

/* ===================== 发牌与渲染 ===================== */
function deal(override?: number[]): void {
  const nextNums = override ? override.slice() : generate24Puzzle(undefined, difficulty);
  resetExpression(nextNums);
  lastClickIndex = -1;
  if (lastClickTimeout != null) {
    window.clearTimeout(lastClickTimeout);
    lastClickTimeout = null;
  }
  dealingAnim = true;
  timer = 0;
  document.body.classList.remove('answer-revealed');
  if (interval) window.clearInterval(interval);
  interval = window.setInterval(() => {
    if (comp.active) return;
    timer++;
    if (mode === 'practice') paintPracticeTimer();
  }, 1000);
  render();
  resultEl.className = 'result';
  resultEl.textContent = i18nT('mg.g24_pick_first');
  enterMatchMode();
}

/* ===================== 退出守卫（gomoku 第 4/6 轮范式）===================== */
const leaveCard = $<HTMLDivElement>('g24-leavecard');
let backGuard = false;
let backLeaving = false;
let pendingLobbyNav = false;

function enterMatchMode(): void {
  document.body.classList.add('in-match');
  armBackGuard();
  playSfx('start');
}

function armBackGuard(): void {
  if (!document.body.classList.contains('in-match')) return;
  try {
    history.pushState({ g24Match: 1 }, '');
    backGuard = true;
  } catch (e) { /* history 不可用则放弃拦截 */ }
}

window.addEventListener('popstate', () => {
  if (backLeaving) {
    backLeaving = false;
    backGuard = false;
    return;
  }
  if (!backGuard) return;
  if (!document.body.classList.contains('in-match')) {
    backGuard = false;
    return;
  }
  try { history.pushState({ g24Match: 1 }, ''); } catch (e) { /* noop */ }
  if (leaveCard) leaveCard.hidden = false;
});

function exitMatchToLobby(): void {
  if (leaveCard) leaveCard.hidden = true;
  backGuard = false;
  document.body.classList.remove('in-match');
  backLeaving = true;
  pendingLobbyNav = true;
  window.setTimeout(() => {
    if (pendingLobbyNav) {
      pendingLobbyNav = false;
      backLeaving = false;
      window.location.replace('/games/24-game/lobby/');
    }
  }, 600);
  try { history.back(); } catch (e) {
    pendingLobbyNav = false;
    backLeaving = false;
    window.location.replace('/games/24-game/lobby/');
  }
}

$('g24-leave-close')?.addEventListener('click', () => { if (leaveCard) leaveCard.hidden = true; });
$('g24-leave-stay')?.addEventListener('click', () => { if (leaveCard) leaveCard.hidden = true; });
$('g24-leave-yes')?.addEventListener('click', exitMatchToLobby);

/* ===================== 音效键与音频保活 ===================== */
const soundBtn = $<HTMLButtonElement>('g24-sound');
if (soundBtn) {
  soundBtn.setAttribute('aria-pressed', String(sfxOn()));
  labelSoundButton(soundBtn, sfxOn());
  onI18nChange(() => labelSoundButton(soundBtn, sfxOn()));
  soundBtn.addEventListener('click', () => {
    const next = !sfxOn();
    setSfx(next);
    soundBtn.setAttribute('aria-pressed', String(next));
    labelSoundButton(soundBtn, next);
    if (next) {
      unlockSfx();
      playSfx('place');
    }
  });
}

const keepAudioAlive = (): void => unlockSfx();
document.addEventListener('pointerdown', keepAudioAlive, { passive: true });
document.addEventListener('touchstart', keepAudioAlive, { passive: true });
document.addEventListener('mousedown', keepAudioAlive, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) keepAudioAlive();
});

let dealingAnim = false;
let lastClickIndex = -1;
let lastClickTimeout: number | null = null;

/** Practice 模式：本局用时 mm:ss */
function paintPracticeTimer(): void {
  const el = document.getElementById('practiceTimer');
  if (!el) return;
  el.textContent = '⏱ ' + fmtClock(timer);
}
function updatePracticeTimer(): void {
  if (mode === 'practice') paintPracticeTimer();
}

/* ===================== E2-11：实时算式舞台（增量视图层） ===================== */
let exprStageEl: HTMLElement | null = null;
let exprLastSig = '';

function stageSafeEval(text: string): number | null {
  try {
    const f = normalize24(text);
    if (!f || !/[0-9]/.test(f)) return null;
    const r = safeEval(f);
    if (typeof r !== 'number' || !Number.isFinite(r)) return null;
    return r;
  } catch {
    return null;
  }
}

function renderExpressionStage(): void {
  const boardEl = $('board');
  const padEl = $('pad');
  if (!boardEl || !padEl) return;
  let stage = exprStageEl && exprStageEl.isConnected ? exprStageEl : $('exprStage');
  if (!stage) {
    stage = document.createElement('div');
    stage.id = 'exprStage';
    stage.className = 'expr-stage';
    stage.setAttribute('data-testid', 'expr-stage');
    stage.innerHTML =
      '<div class="expr-meta">' +
        '<span class="expr-rem" data-role="expr-rem"></span>' +
        '<span class="expr-undo-hint" data-role="expr-undo" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h9.5a5.5 5.5 0 0 1 0 11H11"/></svg>' +
          '<b data-role="expr-undo-n">0</b>' +
        '</span>' +
      '</div>' +
      '<div class="expr-main" data-role="expr-main">' +
        '<span class="expr-eq-wrap" data-role="expr-eq"></span>' +
      '</div>';
    const mainRow = stage.querySelector('.expr-main') as HTMLElement | null;
    const eqWrap = stage.querySelector('[data-role="expr-eq"]');
    if (mainRow) mainRow.insertBefore(formulaEl, eqWrap || null);
    padEl.parentNode?.insertBefore(stage, padEl);
    stage.appendChild(resultEl);
    exprStageEl = stage;
    exprLastSig = '';
  }

  const rem = Math.max(0, numbers.length - usedCardIndices.size);
  const total = numbers.length || 4;
  const undoN = historyStack.length;
  const isCompleteTail = /[0-9)]$/.test(formula) && !endsWithOp(formula);
  const rawVal = isCompleteTail ? stageSafeEval(formula) : null;
  const valText = rawVal === null ? '= ?' : '= ' + (Math.round(rawVal * 100) / 100).toString();

  let exact24 = false;
  if (formula && rawVal !== null && Math.abs(rawVal - 24) < 0.0001) {
    const fVals = ((normalize24(formula)).match(/[0-9]+/g) || []).map(Number);
    if (fVals.length === numbers.length) {
      const pool = numbers.slice();
      let allMatch = true;
      for (const v of fVals) {
        const idx = pool.indexOf(v);
        if (idx < 0) { allMatch = false; break; }
        pool.splice(idx, 1);
      }
      exact24 = allMatch;
    }
  }

  const prettyLen = prettyFormula(formula).length;
  stage.dataset.len = prettyLen > 22 ? 'sm' : prettyLen > 13 ? 'md' : 'lg';
  stage.dataset.state = formula ? 'active' : 'idle';
  stage.classList.toggle('is-win', exact24);

  const remEl = stage.querySelector('[data-role="expr-rem"]');
  if (remEl) {
    let pips = '';
    for (let i = 0; i < total; i++) pips += '<i class="' + (i < rem ? 'on' : '') + '"></i>';
    const html = pips + '<span class="expr-rem-n">' + rem + '/' + total + '</span>';
    if (remEl.innerHTML !== html) remEl.innerHTML = html;
  }
  const undoWrap = stage.querySelector('[data-role="expr-undo"]') as HTMLElement | null;
  if (undoWrap) undoWrap.classList.toggle('is-zero', undoN === 0);
  const undoNum = stage.querySelector('[data-role="expr-undo-n"]');
  if (undoNum && undoNum.textContent !== String(undoN)) undoNum.textContent = String(undoN);

  const eqEl = stage.querySelector('[data-role="expr-eq"]');
  if (eqEl && eqEl.textContent !== valText) eqEl.textContent = valText;

  const sig = formula + '|' + valText + '|' + rem + '|' + undoN;
  if (exprLastSig !== sig) {
    const hadPrev = exprLastSig !== '';
    exprLastSig = sig;
    if (hadPrev) {
      stage.classList.remove('expr-anim');
      void stage.offsetWidth;
      stage.classList.add('expr-anim');
    }
  }
}

function render(): void {
  const dealing = dealingAnim;
  dealingAnim = false;
  cardsEl.innerHTML = buildCardsHtml({ numbers, usedCardIndices, dealing, lastClickIndex });

  if (mode === 'practice') updatePracticeTimer();

  if (formula) {
    formulaEl.innerHTML = buildFormulaHtml(formula);
  } else {
    formulaEl.classList.remove('success');
    formulaEl.innerHTML = buildFormulaHtml('');
  }

  document.querySelectorAll('#diffPick button').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.d === difficulty);
  });
  renderExpressionStage();
}

function computeUsedIndices(): void {
  usedCardIndices.clear();
  for (const i of computeUsedCardIndices(numbers, formula)) usedCardIndices.add(i);
}

/* ===================== 表达式输入（薄适配层 → expression-state reducer） ===================== */
function appendNumber(n: string): void {
  const before = formula;
  dispatchExpr({ type: 'SELECT_CARD', value: Number(n) });
  render();
  checkAnswer();
  if (formula !== before) playSfx('place');
}

function appendOp(op: string): void {
  const before = formula;
  dispatchExpr({ type: 'SELECT_OP', op });
  render();
  checkAnswer();
  if (formula !== before) playSfx('place');
}

function appendOpenParen(): void {
  const before = formula;
  dispatchExpr({ type: 'PAREN_OPEN' });
  render();
  checkAnswer();
  if (formula !== before) playSfx('place');
}

function appendCloseParen(): void {
  const before = formula;
  dispatchExpr({ type: 'PAREN_CLOSE' });
  render();
  checkAnswer();
  if (formula !== before) playSfx('place');
}

function undo(): void {
  dispatchExpr({ type: 'UNDO' });
  render();
  checkAnswer();
}

function clearFormula(): void {
  dispatchExpr({ type: 'CLEAR' });
  render();
  resultEl.className = 'result';
  resultEl.textContent = i18nT('mg.g24_pick_first');
}

function checkAnswer(): void {
  if (!formula) return;
  const ev = evaluateExpression(numbers, formula);
  if (ev.unknownValues.length > 0) {
    resultEl.className = 'result';
    resultEl.textContent = i18nT('mg.g24_invalid_card', { value: ev.unknownValues[0] });
    return;
  }
  if (!ev.isComplete) return;
  if (!ev.usesAllCards) {
    resultEl.className = 'result';
    resultEl.textContent = i18nT('mg.g24_each_once');
    return;
  }
  if (ev.win && ev.value !== null) {
    exprState = { ...exprState, phase: 'solved', lastResult: 'win', is24: true, win: true, value: ev.value };
    onWin();
    return;
  }
  resultEl.className = 'result';
  if (ev.nonFinite || ev.value === null) {
    resultEl.textContent = i18nT('mg.g24_incomplete');
  } else {
    resultEl.textContent = `= ${trimNum(ev.value)} — ${i18nT('mg.g24_away_from', { delta: trimNum(24 - ev.value) })}`;
  }
}

function onWin(): void {
  resultEl.className = 'result ok';
  resultEl.textContent = i18nT('mg.g24_solved');
  formulaEl.classList.add('success');
  scores.solved++;
  saveScores();
  combo++;
  saveCombo();
  emitArenaFeedback(combo >= 2 ? 'combo' : 'success', { combo });
  refreshTop();
  if (interval) {
    window.clearInterval(interval);
    interval = null;
  }
  const sols = countSolutions(numbers);
  if (comp.active) {
    comp.myTime = Math.max(0, (Date.now() - raceStartTs) / 1000);
    comp.submit(true, formula);
    return;
  }
  if (solo.daily.active) {
    void solo.dailySolve();
    return;
  }
  if (solo.timed.active) {
    solo.timedSolve();
    return;
  }
  window.setTimeout(() => showResult({ win: true, sols }), 600);
}

function showResult(o: { win: boolean; sols?: number; answer?: string | null }): void {
  const m = $('modal');
  if (!m) return;
  $('overlay')?.classList.add('show');
  m.innerHTML = resultModalHtml(o);
  $('mNext')?.addEventListener('click', () => {
    $('overlay')?.classList.remove('show');
    deal();
  });
}

function giveHint(): void {
  const ans = solve(numbers.map((n) => ({ value: n, expr: String(n) })));
  if (!ans) {
    toast(i18nT('mg.gs_no_hint'));
    return;
  }
  const { step, approx } = hintStep(ans[1]);
  const kindKey = difficulty === 'hard' ? 'mg.g24_hint_from' : 'mg.g24_hint_try';
  toast(`${i18nT(kindKey)} ${step.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−')}${approx}`);
}

function showAnswer(): void {
  const ans = solve(numbers.map((n) => ({ value: n, expr: String(n) })));
  if (!ans) {
    toast(i18nT('mg.gs_no_solution'));
    return;
  }
  let p = ans[1];
  if (p.startsWith('(') && p.endsWith(')')) p = p.slice(1, -1);
  showResult({ win: true, answer: ans[1] });
  resultEl.className = 'result ok';
  const _ans = p.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
  resultEl.textContent = i18nT('mg.g24_answer', { formula: _ans });
  dispatchExpr({ type: 'REVEAL' });
  lastClickIndex = -1;
  if (lastClickTimeout != null) {
    window.clearTimeout(lastClickTimeout);
    lastClickTimeout = null;
  }
  document.body.classList.add('answer-revealed');
  render();
}

/* ===================== 竞赛实例 ===================== */
let raceStartTs = 0;

const comp = new Competition({
  onRoomReady: () => {
    ui.showRoomView();
  },
  onPlayersChanged: (players, isHost, room) => {
    comp.players = players;
    comp.isHost = isHost;
    if (room) comp.room = room;
    ui.showRoomView();
  },
  onRoundStart: ({ cards, round, maxRounds, timeLimit }) => {
    numbers = cards.slice();
    comp.round = round;
    comp.maxRounds = maxRounds;
    comp.timeLimit = timeLimit;
    compEnterGame();
    ui.closeLobby();
    $('overlay')?.classList.remove('show');
    ui.clearRecon();
    const cs = $('compStatus');
    if (cs) {
      cs.textContent = i18nT('mg.g24_room_live', { round, total: maxRounds });
      cs.setAttribute('data-live', '1');
    }
  },
  onProgress: (p) => {
    comp.done = p.doneCount;
    comp.total = p.total;
    ui.renderRaceProgress({ doneCount: p.doneCount, total: p.total, done: p.done });
  },
  onRoundResult: (p) => {
    ui.showRaceRoundResult(p);
  },
  onGameOver: (p) => {
    ui.showRaceGameOver(p);
  },
  onRematchVote: (p) => ui.renderRematchVote(p),
  onRematchStarted: () => ui.handleRematchStarted(),
  onTimer: (left) => ui.updateCompTimer(left),
  onError: (msg) => {
    const e = $('lobbyErr');
    if (e) e.textContent = msg;
    toast(msg);
  },
  onChat: (m) => ui.pushChat(m),
  onSpectator: ({ count }) => ui.renderSpecBar(count),
  onSelfSpectator: () => {
    toast(i18nT('mg.sg_spectating'));
    ui.renderSpecBar(comp.spectatorCount);
  },
  onReconnect: (s) => ui.setCompRecon(s),
});

const ui = createCompetitionUi(comp, {
  setMode: (m) => setMode(m),
  compLeave: (silent) => compLeave(silent),
  onCompGameOver: () => {
    if (interval) {
      window.clearInterval(interval);
      interval = null;
    }
  },
  getCombo: () => combo,
  getDifficulty: () => difficulty,
});
ui.bindEvents();

const solo = createSoloLoop({
  deal: (cards) => deal(cards),
  renderSide: () => renderSide(),
  enterMatchMode,
  disarmBackGuard: () => {
    backGuard = false;
    document.body.classList.remove('in-match');
  },
  setMode: (m) => setMode(m),
  getFormula: () => formula,
  getNumbers: () => numbers.slice(),
  getCombo: () => combo,
  bumpCombo: () => {
    combo++;
    saveCombo();
    refreshTop();
  },
  skipScore: () => {
    scores.skipped++;
    saveScores();
    refreshTop();
  },
  getProfileAvatar: () => ui.profile.avatar,
});

comp.setDifficulty(difficulty);

function compEnterGame(): void {
  comp.active = true;
  mode = 'battle';
  tabEls.forEach((t) => t.classList.toggle('active', t.dataset.mode === 'battle'));
  document.body.setAttribute('data-mode', 'battle');
  $('compHead')!.classList.remove('hidden');
  $('compCode')!.textContent = comp.room;
  $('diffPick')!.style.display = 'none';
  $('hintBtn')!.style.display = 'none';
  $('answerBtn')!.style.display = 'none';
  $('newBtn')!.classList.add('hidden');
  $('enterBtn')!.classList.add('hidden');
  document.body.classList.toggle('spectate', comp.spectator);
  ui.renderSpecBar(comp.spectatorCount);
  const dock = $('chatDock');
  if (dock) {
    if (!dock.dataset.filled) {
      dock.innerHTML = chatDockHtml('arena');
      dock.dataset.filled = '1';
    }
    dock.classList.remove('hidden');
  }
  ui.renderChatLog();
  $('modeBanner')!.innerHTML = battleBannerHtml(comp.round, comp.maxRounds);
  resultEl.textContent = i18nT('mg.g24_round', { round: comp.round });
  resultEl.className = 'result';
  resetExpression(numbers);
  lastClickIndex = -1;
  raceStartTs = Date.now();
  comp.myTime = 0;
  timer = 0;
  if (interval) window.clearInterval(interval);
  interval = window.setInterval(() => {
    if (!comp.active) return;
    timer++;
    ui.updateCompTimer(comp.timeLimit - Math.min(timer, comp.timeLimit));
  }, 1000);
  dealingAnim = true;
  render();
  renderSide();
  enterMatchMode();
}

function compLeave(silent: boolean): void {
  comp.leave(silent);
  document.body.classList.remove('spectate');
  $('chatDock')?.classList.add('hidden');
  $('specBar')?.classList.add('hidden');
  $('lobbyChat')?.remove();
  if (!silent) {
    setMode('practice');
    document.body.classList.remove('in-match');
    if (leaveCard) leaveCard.hidden = true;
  }
  ui.closeLobby();
}

/* ===================== 侧栏与模式切换 ===================== */
function renderSide(): void {
  if (!sideEl) return;
  sideEl.innerHTML = buildSideHtml({
    mode,
    compActive: comp.active,
    compDone: comp.done,
    compTotal: comp.total,
    compSpectatorCount: comp.spectatorCount,
    dailyStarted: solo.daily.started,
    timedSolved: solo.timed.solved,
    timedBest: solo.timed.best,
    scores,
    combo,
  });
  if (mode === 'daily' && solo.daily.started) void solo.loadDailyBoard();
}

const tabsEl = $('tabs');
const tabEls = tabsEl ? ([...tabsEl.querySelectorAll('.tab')] as HTMLElement[]) : [];
tabEls.forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.mode!)));

function setMode(m: string): void {
  mode = m;
  document.body.setAttribute('data-mode', m);
  tabEls.forEach((t) => t.classList.toggle('active', t.dataset.mode === m));

  solo.stopDaily();
  solo.stopTimed();
  $('compHead')!.classList.add('hidden');
  $('enterBtn')!.classList.add('hidden');
  $('diffPick')!.style.display = '';
  $('hintBtn')!.style.display = '';
  $('answerBtn')!.style.display = '';
  $('newBtn')!.classList.remove('hidden');
  $('modeBanner')!.innerHTML = '';
  $('pracTimerWrap')!.hidden = m !== 'practice';

  if (comp.active) compLeave(true);

  if (m === 'practice') {
    deal();
  } else if (m === 'daily') {
    solo.startDaily();
  } else if (m === 'timed') {
    solo.startTimed();
  } else if (m === 'battle') {
    ui.openLobby(ui.hasPendingRoom() ? 'join' : 'form');
  }
  renderSide();
}

/* ===================== 事件绑定（全部 addEventListener） ===================== */
cardsEl.addEventListener('click', (e) => {
  if (document.body.classList.contains('answer-revealed')) return;
  const c = (e.target as HTMLElement).closest<HTMLElement>('.card');
  if (!c || (comp.active && comp.waiting)) return;
  const i = +(c.dataset.i || 0);
  if (usedCardIndices.has(i)) return;
  flashLast(i);
  appendNumber(String(numbers[i]));
});
cardsEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    const c = (e.target as HTMLElement).closest<HTMLElement>('.card');
    if (c) {
      e.preventDefault();
      if (document.body.classList.contains('answer-revealed')) return;
      const i = +(c.dataset.i || 0);
      if (!usedCardIndices.has(i)) {
        flashLast(i);
        appendNumber(String(numbers[i]));
      }
    }
  }
});

$('pad')!.addEventListener('click', (e) => {
  if (document.body.classList.contains('answer-revealed')) return;
  const b = (e.target as HTMLElement).closest<HTMLElement>('.op-btn');
  if (!b) return;
  if (b.dataset.act === 'undo') return undo();
  if (b.dataset.act === 'clear') return clearFormula();
  if (comp.active && comp.waiting) return;
  const v = b.dataset.v || '';
  if (v === '(') return appendOpenParen();
  if (v === ')') return appendCloseParen();
  if (v && '+-*/'.includes(v)) return appendOp(v);
});

/** 标记"刚点击的牌"高亮：600ms 后自动清除 */
function flashLast(i: number): void {
  lastClickIndex = i;
  if (lastClickTimeout != null) window.clearTimeout(lastClickTimeout);
  lastClickTimeout = window.setTimeout(() => {
    lastClickIndex = -1;
    lastClickTimeout = null;
    render();
  }, 600);
  render();
}

$('newBtn')!.addEventListener('click', () => {
  if (comp.active) return;
  deal();
});
$('hintBtn')!.addEventListener('click', giveHint);
$('answerBtn')!.addEventListener('click', () => {
  if (solo.daily.active && solo.daily.started) {
    void solo.dailyTimeUp();
    return;
  }
  if (solo.daily.active) return;
  if (comp.active) {
    toast(i18nT('mg.gs_comp_no_answer'));
    return;
  }
  showAnswer();
});

document.querySelectorAll('#diffPick button').forEach((b) => {
  b.addEventListener('click', () => {
    if (comp.active) return;
    difficulty = (b as HTMLElement).dataset.d as Difficulty;
    localStorage.setItem('24_diff', difficulty);
    comp.setDifficulty(difficulty);
    deal();
  });
});

document.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (document.body.classList.contains('answer-revealed')) return;
  if (comp.active && comp.waiting) return;
  if (e.key >= '1' && e.key <= '4') {
    const i = +e.key - 1;
    if (i < numbers.length && !usedCardIndices.has(i)) {
      flashLast(i);
      appendNumber(String(numbers[i]));
    }
  } else if (e.key === '+') appendOp('+');
  else if (e.key === '-') appendOp('-');
  else if (e.key === '*') appendOp('*');
  else if (e.key === '/') appendOp('/');
  else if (e.key === '(') appendOpenParen();
  else if (e.key === ')') appendCloseParen();
  else if (e.key === 'Backspace') {
    e.preventDefault();
    undo();
  } else if (e.key === 'c' || e.key === 'C') clearFormula();
});

initShareBindings();

/* ===================== 初始化 ===================== */
loadScores();
loadCombo();
refreshTop();

onI18nChange(() => {
  render();
  renderSide();
  const csIdle = $('compStatus');
  if (csIdle && !csIdle.getAttribute('data-live')) {
    csIdle.textContent = i18nT('mg.g24_room_idle');
  }
  if (resultEl && resultEl.textContent === 'mg.g24_pick_first') {
    resultEl.textContent = i18nT('mg.g24_pick_first');
  }
  solo.rerenderI18n();
});

(function init(): void {
  const params = new URLSearchParams(location.search);
  const startMode = params.get('mode');
  const hasRoom = ui.initRoomFromUrl(params);

  deal();
  renderSide();

  if (startMode === 'daily') window.setTimeout(() => setMode('daily'), 0);
  else if (startMode === 'timed') window.setTimeout(() => setMode('timed'), 0);
  else if (startMode === 'battle' || startMode === 'random') window.setTimeout(() => setMode('battle'), 0);

  if (hasRoom) {
    window.setTimeout(() => setMode('battle'), 0);
  }

  $('enterBtn')?.classList.remove('hidden');
  if (!isProdEnv()) {
    const ribbon = document.createElement('div');
    ribbon.className = 'md-demo-ribbon';
    ribbon.setAttribute('role', 'status');
    const paintRibbon = (): void => { ribbon.textContent = i18nT('mg.gs_demo_ribbon'); };
    paintRibbon();
    onI18nChange(paintRibbon);
    const style = document.createElement('style');
    style.textContent =
      '.md-demo-ribbon{position:fixed;left:0;right:0;top:0;z-index:9997;padding:7px 12px;' +
      'background:#7C2D12;color:#FEF3C7;font:600 12px/1.35 system-ui,-apple-system,sans-serif;' +
      'text-align:center;letter-spacing:.01em}';
    document.head.appendChild(style);
    document.body.appendChild(ribbon);
  }

  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    const t = ev.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || (t as HTMLElement).isContentEditable)) return;
    const lb = $('lobby');
    if (lb && lb.classList.contains('show')) {
      ev.preventDefault();
      ui.closeLobby();
      return;
    }
    const ov = $('overlay');
    if (ov && ov.classList.contains('show')) {
      ev.preventDefault();
      ov.classList.remove('show');
    }
  });
})();

initTheme();
initArenaMatchHud({ game: 'g24', leaveCardId: 'g24-leavecard', soundBtnId: 'g24-sound', titleKey: 'nav.game_24', lobbyUrl: '/games/24-game/lobby/' });
