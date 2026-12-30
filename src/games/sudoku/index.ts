import { initTheme } from '../../theme';
/* === 通用竞赛外壳（1v1+多人+随机匹配） === */
import { mountCompetition } from "../_shared/mp-client";
import { recordDaily } from '../cross-game';
import { createSudokuAdapter } from "../_shared/mp-adapters/sudoku";
/**
 * 9×9 数独 · UI 编排（beta 版：全部本地，无 API 依赖）
 * 模式：solo（3 难度）/ daily（seeded 每日一题）/ timed（45s 连解）
 * 🔴 2026-10-27 用户拍板：Duel Bot（本地机器人对战）已整体删除（BOT_PACE/scheduleBot/
 *    finishDuel/bot 聊天/owner 分格等）。对战需求由 ?mode=battle 在线竞赛（mp-client）承接。
 * 视觉：24 ARENA 同款 token（body.arena remap），ember=你、teal=冲突、paper=固定线索
 * 9×9 专属：pencil-mark 笔记模式（cell 内 3×3 候选微格）、3×3 宫线、进度 HUD（filled/mistakes/time）。
 */

import '@tri-sites/design-system/styles';
import '../../styles/game-shell.css';
import '../_shared/game-shell-stage.css';
import '../_shared/arena-skin.css';
import './sudoku.css';
import '../_shared/sudoku-readability.css';
import { initArenaMatchHud } from '../_shared/arena-match-hud';
import { initI18n, mountHeader, toast } from '@tri-sites/design-system';
import {
  candidates,
  colOf,
  dailyPuzzle,
  findConflicts,
  generatePuzzle,
  generatePuzzleIdle,
  boxOf,
  rowOf,
  shanghaiDateKey,
  mulberry32,
  type Difficulty,
  type Grid,
  type Puzzle,
} from './engine';
import { playSfx } from '../../shared/sfx';
import { emitArenaFeedback } from '../../shared/arena-feedback';
import { bindLeaveCard, enterMatchMode, exitMatchToLobby } from '../_shared/match-guard';
import { bindSoundButton, keepAudioAlive } from '../_shared/match-sound';
import { createSudokuTimer, formatSudokuSec as fmt } from '../_shared/sudoku-kit/timer';
import { createSudokuResultDialog, readSudokuStore as readJSON } from '../_shared/sudoku-kit/result-dialog';
import { createSudokuAutoAction, createSudokuHintAction, bindSudokuToolButtons, bindSudokuPadControls, bindSudokuKeyboard } from '../_shared/sudoku-kit/controls';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

import { i18nT, i18nSafe, escHtml, onI18nChange } from '../_shared/i18n-t';
import { syncSudokuToolLabels } from '../_shared/sudoku-readability';
initI18n();
mountHeader(($('header') as HTMLElement | null) ?? document.createElement('div'), {
  brandName: 'NumeriDuel',
  brandSub: 'Sudoku 9×9',
  brandSubKey: 'math_home.g_s9',
  mark: '▦',
  nav: [
    { labelKey: 'nav.home', href: '/' },
    { labelKey: 'nav.games', href: '/#games' },
    ],
});

type Mode = 'solo' | 'daily' | 'timed';

const TIMED_LIMIT = 45;
const MAX_MISTAKES = 3; // 累计 3 次错误即负

// 🔴 难度名走字典：原来硬编码英文，切 de/es/fr 时最佳成绩面板与每日横幅会漏英文
const diffLabel = (d: Difficulty): string => i18nSafe(`difficulty.${d}`);

/* ─── 状态 ─── */
const st = {
  view: 'lobby' as 'lobby' | 'play',
  mode: 'solo' as Mode,
  diff: 'standard' as Difficulty,
  puzzle: null as Puzzle | null,
  grid: new Array(81).fill(0) as Grid, // 当前值
  filledBy: new Array(81).fill(0) as number[], // 1 玩家填（撤销恢复用）
  marks: Array.from({ length: 81 }, () => new Set<number>()), // pencil marks
  sel: -1,
  running: false,
  startTs: 0,
  elapsed: 0,
  timer: null as number | null,
  mistakes: 0,
  flash: new Set<number>(), // 临时错误高亮
  notes: false,
  undoStack: [] as UndoEntry[],
  // timed
  timedSolved: 0,
  timedDealt: 0, // 本轮共发过几盘（dealt − solved = unsolved）
  timedStreak: 0,
  timedStartTs: 0,
};

let conflictCache: Set<number> = new Set();
/** 「选格」初始文案跟踪（P2-5）：resetBoard 写入，renderMatchChrome 判定是否重写 */
let pickFirstText = '';

const LS_BEST = 's9_best_v1';
const LS_DAILY = 's9_daily_v1';
const timer = createSudokuTimer({
  state: st,
  timedLimitSec: TIMED_LIMIT,
  soloClockStyle: 'mmss',
  onTimeout: () => resultDialog.endTimed(),
});
const resultDialog = createSudokuResultDialog({
  classPrefix: 's9',
  bestStorageKey: LS_BEST,
  dailyStorageKey: LS_DAILY,
  maxMistakes: MAX_MISTAKES,
  recordBestOnDaily: false,
  bestKeyFor: (_mode, diff) => diff || st.diff,
  shanghaiDateKey,
  onRecordDaily: (sec) => recordDaily('sudoku', { durationSec: sec }),
  timedState: st,
  getSnapshot: () => ({ mode: st.mode, diff: st.diff, elapsed: st.elapsed, running: st.running }),
  onStopTimer: () => timer.stop(),
  canContinueTimed: () => st.mode === 'timed' && timer.withinTimedLimit() && Boolean(st.puzzle),
  onNextTimedDeal: () => {
    st.puzzle = newRoundPuzzle();
    st.timedDealt++;
    resetBoard(true);
    renderBoard();
    timer.begin();
  },
  onRetryFromModal: () => startRound(),
  onRetryTimedFromModal: () => {
      st.timedSolved = 0;
      st.timedStreak = 0;
      startRound();
    },
  onGoLobby: () => goLobby(),
});
const autoMarks = createSudokuAutoAction({
  isRunning: () => st.running,
  getGiven: () => (st.puzzle ? st.puzzle.puzzle : null),
  grid: () => st.grid,
  candidatesFor: (i) => candidates(st.grid, i),
  pushUndo,
  setMarks: (i, m) => { st.marks[i] = m; },
  onRender: renderBoard,
  notify: toast,
});
const giveHint = createSudokuHintAction({
  maxNumber: 9,
  boxReasonKey: 'mg.sd_reason_box3',
  unreliablePolicy: 'keep-or-random',
  rowOf,
  colOf,
  boxOf,
  getBoard: () => (st.puzzle ? { running: st.running, grid: st.grid, given: st.puzzle.puzzle, solution: st.puzzle.solution } : null),
  onSelect: (i) => { st.sel = i; },
  onRender: renderBoard,
  notify: toast,
});

/* ═══ 模式选择页（独立 MPA 入口，与 24 点 lobby 同构）═══ */
const LOBBY_URL = '/games/sudoku/lobby/';
const goLobby = (): void => {
  location.href = LOBBY_URL;
};

/* ═══ 退出守卫 + 沉浸态（24-game 第 1/4/6 轮范式 · 2026-10-03 接入）═══ */
const MATCH_GUARD_OPTS = { leaveCardId: 's9-leavecard', lobbyUrl: LOBBY_URL };
bindLeaveCard(MATCH_GUARD_OPTS);
bindSoundButton('s9-sound');
keepAudioAlive();
// 顶栏 "🏠 Lobby" 按钮 → 统一走退出出口（保留 in-match 沉浸态守卫）
const s9LobbyBtn = $<HTMLButtonElement>('backLobby');
if (s9LobbyBtn) s9LobbyBtn.addEventListener('click', () => exitMatchToLobby(MATCH_GUARD_OPTS));

function enterMode(m: Mode): void {
  timer.stop();
  st.view = 'play';
  st.mode = m;
  document.querySelectorAll<HTMLButtonElement>('#tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === m));
  $('diffPick')!.style.display = m === 'daily' ? 'none' : '';
  $('padTools')!.classList.toggle('hidden', m === 'daily');
  $('hintBtn')!.style.display = '';
  startRound();
  // 进对局统一入口（24-game 范式 · 2026-10-03 接入 sudoku 系）
  enterMatchMode(MATCH_GUARD_OPTS);
  playSfx('start');
}

/* ═══ 开局 ═══ */
/* 🔴 横幅必须独立成函数：enterMode() 发生在 dict 异步就绪之前，
   直接把 i18nT() 的结果写进 DOM 会把裸 key 固化下来（RULES-FE-D.md #88/#133 同类）。
   ⚠️ timed 的「已解/连对」由 tick() 每秒写入 #tmSolved/#tmStreak，
      标签与数值必须分开成节点，不能把整句拍平成字符串。 */
function renderModeBanner(): void {
  const m = st.mode;
  const wrap = (inner: string, cls = 'banner daily'): void => {
    banner(`<div class="${cls}"><div class="daily-top"><div class="daily-meta">${inner}</div></div></div>`);
  };
  if (m === 'daily') {
    wrap(
      `<div class="b-title">🌐 ${escHtml(i18nSafe('ml.mt_sd_daily'))} #${escHtml(shanghaiDateKey())}</div>`
      + `<div class="b-sub">${escHtml(i18nSafe('mg.sd_banner_daily_world'))}</div>`,
    );
    return;
  }
  if (m === 'timed') {
    wrap(
      `<div class="b-title">${escHtml(i18nSafe('mg.sd_banner_timed', { limit: TIMED_LIMIT }))}</div>`
      + `<div class="b-sub">${escHtml(i18nSafe('mg.pyr_lbl_solved'))} <b id="tmSolved">${st.timedSolved}</b> · `
      + `${escHtml(i18nSafe('mg.pyr_lbl_streak'))} <b id="tmStreak">${st.timedStreak}</b> · `
      + `${escHtml(i18nSafe('mg.sd_mistakes_end', { max: MAX_MISTAKES }))}</div>`,
      'banner daily timed',
    );
    return;
  }
  wrap(
    `<div class="b-title">${escHtml(i18nSafe('mg.sd_banner_solo_diff', { diff: diffLabel(st.diff) }))}</div>`
    + `<div class="b-sub">${escHtml(i18nSafe('mg.sd_banner_solo_sub'))}</div>`,
  );
}

function startRound(): void {
  timer.stop();
  st.undoStack.length = 0;
  if (st.mode === 'daily') {
    // 每日盘确定性种子、全球同题，同步生成不耗时，保持原路径
    st.puzzle = dailyPuzzle(shanghaiDateKey());
    beginAfterPuzzle();
    return;
  }
  // T-002：solo / timed 走分片生成（requestIdleCallback ≤8ms 切片），
  // 消除 hard 档「点 New Grid 同步冻结主线程 ~120ms」的长任务。
  // timed 的计时窗口改为「盘就绪后」再开，不把生成耗时算进玩家计时。
  if (generating) return; // 分片生成期间防抖，避免连点叠生成
  generating = true;
  roundNonce = (roundNonce + 1) | 0;
  void generatePuzzleIdle(st.diff, mulberry32((Date.now() ^ (roundNonce * 0x9e3779b9)) >>> 0)).then((pz) => {
    generating = false;
    st.puzzle = pz;
    if (st.mode === 'timed') timer.startTimedWindow();
    beginAfterPuzzle();
  });
}

function beginAfterPuzzle(): void {
  renderModeBanner();
  resetBoard();
  renderBoard();
  renderSide();
  timer.begin();
}

/* 🔴 字典就绪前 startRound() 已经把裸 key 写进 #modeBanner 了，这里补一次重画。 */
onI18nChange(() => {
  renderModeBanner();
  renderSide();
  renderMatchChrome();
  syncSudokuToolLabels();
});
syncSudokuToolLabels();

let roundNonce = 0;
let generating = false; // T-002 分片生成中守卫
function newRoundPuzzle(): Puzzle {
  roundNonce = (roundNonce + 1) | 0;
  return generatePuzzle(st.diff, mulberry32((Date.now() ^ (roundNonce * 0x9e3779b9)) >>> 0));
}

function resetBoard(keepClock = false): void {
  const p = st.puzzle!;
  st.grid = p.puzzle.slice();
  st.filledBy = new Array(81).fill(0);
  st.marks = Array.from({ length: 81 }, () => new Set<number>());
  st.sel = -1;
  st.mistakes = 0;
  st.notes = false;
  $('notesBtn')!.classList.remove('on');
  timer.resetClock(keepClock);
  conflictCache = findConflicts(st.grid);
  pickFirstText = i18nT('mg.sg_pick_first');
  $('result')!.textContent = pickFirstText;
}

/* 对局 chrome 的字典文案集中在此：字典就绪前 startRound() 会写入裸 key，
   由 onI18nChange 整块重画（RULES-FE-E.md #136/#137 同族：接了 key ≠ 画对了）。
   🔴 P2-5（2026-10-27 审计）：仅在 result 还空、还是裸 key、或仍显示「选格」初始文案时才重写 ——
   字典就绪晚于玩家操作 / 切语言时，不得把 hint 输出、落子提示冲回初始文案。 */
function renderMatchChrome(): void {
  const cur = $('result')!.textContent ?? '';
  if (cur && !/^(mg|ml)\./.test(cur) && cur !== pickFirstText) return;
  pickFirstText = i18nT('mg.sg_pick_first');
  $('result')!.textContent = pickFirstText;
}

/* ═══ 棋盘渲染 ═══ */
function cellClass(i: number): string {
  const cls = ['c9cell'];
  // 3×3 宫线：竖粗线在 col3、6 后（0-based col 2、5），横粗线在 row3、6 后（row 2、5）
  if (colOf(i) % 3 === 2) cls.push('bx-c');
  if (rowOf(i) % 3 === 2) cls.push('bx-r');
  const v = st.grid[i];
  if (st.puzzle!.puzzle[i]) cls.push('given');
  else if (v) cls.push('entry');
  if (st.sel === i) cls.push('sel');
  if (conflictCache.has(i) || st.flash.has(i)) cls.push('conflict');
  if (!v && st.marks[i].size) cls.push('marks');
  if (st.sel >= 0 && st.grid[st.sel]) {
    if (i !== st.sel && (rowOf(i) === rowOf(st.sel) || colOf(i) === colOf(st.sel) || boxOf(i) === boxOf(st.sel))) cls.push('peer');
    if (i !== st.sel && v && v === st.grid[st.sel]) cls.push('same');
  }
  return cls.join(' ');
}

/** 三级网格线的中间两级（细线 + 3×3 宫粗线），SVG crispEdges 按 1/dpr 折算物理像素；
 *  外框最粗一级由 .s9-board 的 CSS border 承担。ResizeObserver + matchMedia(resolution) 监听重建。 */
function buildGridLines(board: HTMLElement): void {
  const build = (): void => {
    const old = board.querySelector('.grid-lines');
    if (old) old.remove();
    const dpr = window.devicePixelRatio || 1;
    const W = board.clientWidth;
    if (!W) return;
    const cell = W / 9;
    const thin = 1 / dpr, thick = 2 / dpr;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'grid-lines');
    svg.setAttribute('viewBox', `0 0 ${W} ${W}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    const rect = (x: number, y: number, w: number, h: number, cls: string): void => {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', String(w));
      r.setAttribute('height', String(h));
      // 颜色留在 CSS（.l-cell/.l-box → var(--s9-line-*)），主题切换自动跟随，无需重建
      r.setAttribute('class', cls);
      svg.appendChild(r);
    };
    for (let i = 1; i <= 8; i++) {
      // 3×3 宫线：i=3、6（第 3、6 格后）为粗线，其余为细线
      const box = i % 3 === 0;
      const w = box ? thick : thin;
      const cls = box ? 'l-box' : 'l-cell';
      rect(i * cell - w / 2, 0, w, W, cls);
      rect(0, i * cell - w / 2, W, w, cls);
    }
    board.appendChild(svg);
  };
  const schedule = (): void => { requestAnimationFrame(build); };
  schedule();
  window.addEventListener('resize', schedule);
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(board);
  // DPR/缩放变化监听：resolution 媒体查询一次性监听链
  const watchDpr = (): void => {
    const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener('change', () => { schedule(); watchDpr(); }, { once: true });
  };
  watchDpr();
}

function renderBoard(): void {
  const el = $('s9board')!;
  if (!el.dataset.built) {
    let html = '';
    for (let r = 0; r < 9; r++) {
      html += `<div class="s9-row" role="row" aria-rowindex="${r + 1}">`;
      for (let c = 0; c < 9; c++) {
        const i = r * 9 + c;
        html += `<div class="c9cell" data-i="${i}" role="gridcell" tabindex="-1" aria-colindex="${c + 1}"></div>`;
      }
      html += `</div>`;
    }
    el.innerHTML = html;
    el.dataset.built = '1';
    el.setAttribute('role', 'grid');
    el.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
      if (t) selectCell(Number(t.dataset.i));
    });
    // 首次构建棋盘后注入 SVG 网格线覆盖层（宫粗线 + 细线），并监听尺寸/DPR 变化
    buildGridLines(el);
  }
  conflictCache = findConflicts(st.grid);
  el.querySelectorAll<HTMLElement>('.c9cell').forEach((c) => {
    const i = Number(c.dataset.i);
    const cls = cellClass(i);
    if (c.className !== cls) c.className = cls;
    let html: string;
    if (st.grid[i]) html = `<span>${st.grid[i]}</span>`;
    else if (st.marks[i].size) {
      let cells = '';
      for (let n = 1; n <= 9; n++) cells += `<i class="${st.marks[i].has(n) ? 'on' : ''}">${n}</i>`;
      html = `<div class="n9">${cells}</div>`;
    } else html = '';
    if (c.innerHTML !== html) c.innerHTML = html;
    // 读屏可用 —— 数值/空态同步到 aria-label（纯格式，不新增词典键）
    const aria = st.grid[i] ? `R${rowOf(i) + 1}C${colOf(i) + 1}=${st.grid[i]}` : `R${rowOf(i) + 1}C${colOf(i) + 1}`;
    if (c.getAttribute('aria-label') !== aria) c.setAttribute('aria-label', aria);
    if (c.tabIndex !== (i === st.sel ? 0 : -1)) c.tabIndex = i === st.sel ? 0 : -1;
    const sel = String(i === st.sel);
    if (c.getAttribute('aria-selected') !== sel) c.setAttribute('aria-selected', sel);
  });
  updateSideStats();
}

/* ═══ 侧栏 Grid status 实时刷新 + 数字键盘剩余计数 ═══ */
function updateSideStats(): void {
  const filled = $('statFilled');
  if (filled) filled.textContent = `${st.grid.filter((v) => v).length}/81`;
  const lv = $('sideLives');
  if (lv) [...lv.children].forEach((el, idx) => (el as HTMLElement).classList.toggle('off', idx < st.mistakes));
  updatePad();
}

function updatePad(): void {
  const pad = $('s9pad');
  if (!pad) return;
  pad.querySelectorAll<HTMLButtonElement>('.pk[data-v]').forEach((b) => {
    const v = Number(b.dataset.v);
    const left = 9 - st.grid.filter((x) => x === v).length;
    const badge = b.querySelector('.pk-left');
    if (badge) badge.textContent = left > 0 ? String(left) : '';
    b.classList.toggle('done', left <= 0);
    // 置灰必须真禁用：此前只加 .done 样式，click handler 仍会 place() → 白扣一命
    b.disabled = left <= 0;
  });
}

function selectCell(i: number): void {
  if (!st.running) return;
  st.sel = i; // given 也允许选中做 peer/same 高亮
  renderBoard();
  focusCell(i);
}

/* ═══ T-004 键盘可达性（roving tabindex 闭环）═══
   方向键格间导航 / 数字键填数由 bindSudokuKeyboard（window 级）提供，
   选中格移动后把 DOM 焦点落到选中格，键盘/读屏用户全程可操作。 */
function focusCell(i: number): void {
  if (i < 0) return;
  const c = $('s9board')!.querySelector<HTMLElement>(`.c9cell[data-i="${i}"]`);
  if (c) c.focus();
}

/* ═══ 填数 / 笔记 ═══ */
let padNudgeAt = 0;
function nudgePick(): void {
  const now = Date.now();
  if (now - padNudgeAt < 2000) return; // 2s 节流，避免连点刷屏
  padNudgeAt = now;
  toast(i18nT('mg.sg_pick_cell'));
}

/** 落子/错误的一次性动效（直接挂 class，下一次 renderBoard 自然移除） */
function flashCell(i: number, cls: string, ms: number): void {
  const el = $('s9board')!.querySelector<HTMLElement>(`.c9cell[data-i="${i}"]`);
  if (!el) return;
  el.classList.add(cls);
  window.setTimeout(() => el.classList.remove(cls), ms);
}

/** 从 from 之后（环绕）找下一个可填空格；无则 -1 */
function nextClaimable(from: number): number {
  for (let k = 1; k <= 81; k++) {
    const i = (from + k) % 81;
    if (st.grid[i] || st.puzzle!.puzzle[i]) continue;
    return i;
  }
  return -1;
}

/* ─── Undo：经典数独的高频功能，撤销当前格上一步 ─── */
interface UndoEntry { i: number; grid: number; filledBy: number; marks: number[]; }

function pushUndo(i: number): void {
  st.undoStack.push({ i, grid: st.grid[i], filledBy: st.filledBy[i], marks: [...st.marks[i]] });
  if (st.undoStack.length > 200) st.undoStack.shift(); // 防御性上限
}

function undo(): void {
  if (!st.running) return;
  const e = st.undoStack.pop();
  if (!e) {
    toast(i18nT('mg.sg_nothing_undo'));
    return;
  }
  st.grid[e.i] = e.grid;
  st.filledBy[e.i] = e.filledBy;
  st.marks[e.i] = new Set(e.marks);
  renderBoard();
  checkWin();
}

function place(v: number): void {
  if (!st.running) return;
  if (st.sel < 0) {
    nudgePick();
    return;
  }
  const i = st.sel;
  if (st.puzzle!.puzzle[i]) {
    toast(i18nT('mg.sg_clue_fixed'));
    return;
  }
  // 笔记模式：切换候选标记
  if (st.notes) {
    if (st.grid[i]) return;
    pushUndo(i);
    const m = st.marks[i];
    if (m.has(v)) m.delete(v);
    else m.add(v);
    renderBoard();
    return;
  }
  // 普通模式：填入并即时校验对错（有解 → 与解比对）
  const correct = v === st.puzzle!.solution[i];
  if (!correct) {
    st.mistakes++;
    pushUndo(i);
    st.grid[i] = v;
    st.filledBy[i] = 1;
    st.flash.add(i);
    renderBoard();
    flashCell(i, 'shake', 400);
    emitArenaFeedback('error', { targetEl: document.querySelector('.s9-board') as HTMLElement | null });
    if (st.mistakes >= MAX_MISTAKES) {
      window.setTimeout(() => resultDialog.endMistakes(), 500);
    }
    window.setTimeout(() => {
      if (st.grid[i] === v) {
        st.grid[i] = 0;
        st.filledBy[i] = 0;
      }
      st.flash.delete(i);
      renderBoard();
    }, 650);
    st.sel = i;
    return;
  }
  // 正确
  pushUndo(i);
  st.grid[i] = v;
  st.filledBy[i] = 1;
  st.marks[i].clear();
  const nx = nextClaimable(i);
  st.sel = nx >= 0 ? nx : i; // 填对后自动跳到下一空格，连解提速
  renderBoard();
  flashCell(i, 'pop', 320);
  checkWin();
}

function erase(): void {
  if (!st.running) return;
  if (st.sel < 0) {
    nudgePick();
    return;
  }
  const i = st.sel;
  if (st.puzzle!.puzzle[i]) return;
  if (st.notes && !st.grid[i]) {
    pushUndo(i);
    st.marks[i].clear();
    renderBoard();
    return;
  }
  pushUndo(i);
  st.grid[i] = 0;
  st.filledBy[i] = 0;
  renderBoard();
}

function toggleNotes(): void {
  st.notes = !st.notes;
  $('notesBtn')!.classList.toggle('on', st.notes);
}

/* ═══ 胜负 ═══ */
function checkWin(): void {
  if (!st.puzzle) return;
  const complete = st.grid.every((v, i) => v === st.puzzle!.solution[i]);
  if (!complete) return;
  timer.stop();
  emitArenaFeedback('win', { targetEl: document.querySelector('.s9-board') as HTMLElement | null });
  if (st.mode === 'timed') resultDialog.winTimed();
  else resultDialog.winSoloDaily();
}

/* ═══ 侧栏 / 大厅 ═══ */
function renderSide(): void {
  const el = $('side')!;
  const p = st.puzzle;
  const filled = st.grid.filter((v) => v).length;
  const holes = p ? p.holes.length : 0;
  const mistakesLine =
    `<div class="stat-row"><span>${escHtml(i18nT('mg.sd_lbl_mistakes'))}</span><span class="lives" id="sideLives"><i class="${st.mistakes < 1 ? '' : 'off'}"></i><i class="${st.mistakes < 2 ? '' : 'off'}"></i><i class="${st.mistakes < 3 ? '' : 'off'}"></i></span></div>`;
  let bestRow = '';
  if (st.mode === 'solo') {
    const b = readJSON<Record<string, number>>(LS_BEST, {});
    bestRow =
      `<div class="panel"><h3>${escHtml(i18nT('mg.sd_panel_best_times'))}</h3>` +
      (['easy', 'standard', 'hard'] as Difficulty[])
        .map((d) => `<div class="stat-row"><span>${escHtml(diffLabel(d))}</span><b>${b[d] ? escHtml(fmt(b[d])) : '—'}</b></div>`)
        .join('') +
      '</div>';
  } else if (st.mode === 'daily') {
    bestRow = `<div class="panel"><h3>${escHtml(i18nT('mg.sd_panel_daily'))}</h3>`
      + `<div class="hint-step"><b>·</b><span>${escHtml(i18nT('mg.sd_daily_note'))}</span></div></div>`;
  }
  el.innerHTML =
    `<div class="panel"><h3>${escHtml(i18nT('mg.sd_panel_grid_status'))}</h3>` +
    `<div class="stat-row"><span>${escHtml(i18nT('mg.sd_lbl_cells_filled'))}</span><b id="statFilled">${filled}/81</b></div>` +
    `<div class="stat-row"><span>${escHtml(i18nT('mg.sd_lbl_empty'))}</span><b>${holes}</b></div>` +
    `<div class="stat-row"><span>${escHtml(i18nT('mg.shared_lbl_difficulty'))}</span><b>${escHtml(st.mode === 'daily' ? i18nT('mg.shared_daily_fixed') : diffLabel(st.diff))}</b></div>` +
    mistakesLine +
    `<div class="hint-step"><b>·</b><span>${escHtml(i18nT('mg.sd_hint_click9'))}</span></div></div>` +
    bestRow;
}

/* ═══ banner / modal / toast ═══ */
function banner(html: string): void {
  $('modeBanner')!.innerHTML = html;
}

/* ═══ 事件绑定 ═══ */
document.querySelectorAll<HTMLButtonElement>('#tabs .tab').forEach((t) => {
  t.addEventListener('click', () => enterMode(t.dataset.mode as Mode));
});

document.querySelectorAll<HTMLButtonElement>('#diffPick button').forEach((b) => {
  b.addEventListener('click', () => {
    st.diff = b.dataset.d as Difficulty;
    document.querySelectorAll<HTMLButtonElement>('#diffPick button').forEach((x) => x.classList.toggle('active', x === b));
    if (st.mode === 'solo') startRound();
  });
});

bindSudokuPadControls({ padId: 's9pad', onUndo: undo, onErase: erase, onToggleNotes: toggleNotes, onPlace: place });

// 🔴 修复 (2026-10-28 审计 P2)：原本这里又给 #backLobby 绑了一次 goLobby（硬跳转 location.href），
// 与上方第 124 行的 exitMatchToLobby（带二次确认守卫）形成「一次点击两个 handler」竞争，
// 硬跳转先执行 → 退出守卫的二次确认永远不弹。删掉这行，只保留带守卫的退出出口。
bindSudokuToolButtons({ onNew: startRound, onAuto: autoMarks, onHint: giveHint });

bindSudokuKeyboard({
  maxNumber: 9,
  size: 9,
  getView: () => st.view,
  getSel: () => st.sel,
  setSel: (i) => { st.sel = i; focusCell(i); },
  rowOf,
  colOf,
  onPlace: place,
  onErase: erase,
  onToggleNotes: toggleNotes,
  onRender: renderBoard,
  isModalOpen: () => resultDialog.isOpen(),
  onCloseModal: () => resultDialog.hide(),
  onExitLobby: goLobby,
});
resultDialog.bindOverlayDismiss();

/* ═══ init ═══ */
// 深链契约：?mode=solo|daily|timed —— 由模式选择页的模式卡链接进来。
// 不带 mode 直达牌桌时回落到模式选择页，与 24 点「lobby → card table」的两段式保持一致。
const isMode = (m: string): m is Mode => m === 'solo' || m === 'daily' || m === 'timed';
const qs = new URLSearchParams(location.search);
const modeFromUrl = qs.get('mode') || '';

// 深链 ?d=easy|standard|hard —— 由模式选择页的难度行带入。
// 必须在 enterMode() 之前落到 st.diff，否则会先用默认难度发牌再被覆盖。
const isDiff = (x: string): x is Difficulty => x === 'easy' || x === 'standard' || x === 'hard';
const dFromUrl = qs.get('d') || '';
if (isDiff(dFromUrl)) {
  st.diff = dFromUrl;
  document.querySelectorAll<HTMLButtonElement>('#diffPick button').forEach((b) => {
    b.classList.toggle('active', b.dataset.d === dFromUrl);
  });
}

if (modeFromUrl === "battle" || modeFromUrl === "random" || (new URLSearchParams(location.search).get('room') || '').trim()) {
  mountCompetition({
    adapter: createSudokuAdapter({ gameType: 'sudoku', label: 'Sudoku', size: 9, difficulty: st.diff, rounds: 3, timeLimit: 240 }),
    tabsEl: document.querySelector("#tabs") as HTMLElement | null,
    tabLabelKey: 'mg.shared_tab_competition',
    hideOnOpen: ['#playView'],
  });
} else if (isMode(modeFromUrl)) {
  enterMode(modeFromUrl);
} else {
  location.replace(LOBBY_URL);
}

renderSide();

/* 昼夜主题：应用已保存/系统偏好 + 绑定侧栏 .sb-theme（壳层翻转，对局区保持深色） */
initTheme();
initArenaMatchHud({ game: 's9', leaveCardId: 's9-leavecard', soundBtnId: 's9-sound', titleKey: 'math_home.g_s9', lobbyUrl: '/games/sudoku/lobby/' });
