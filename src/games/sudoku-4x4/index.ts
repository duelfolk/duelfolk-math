import { initTheme } from '../../theme';
/**
 * 4×4 数独 · UI 编排（小朋友入门款）
 * 模式：solo / daily（每日种子题）/ timed（45s 连解）/ battle（好友对战）/ random（随机匹配，走竞赛外壳）
 * 视觉：24 ARENA 同款 token（body.arena remap），三级 SVG 网格线（2×2 宫粗线），
 *       大字号数字（clamp 1.8–2.7rem），2×2 数字键盘呼应宫结构。
 * 单档（无难度分级）；battle/random 由 mountCompetition 接管（CF DO 路径）。
 */

import '@tri-sites/design-system/styles';
import { recordDaily } from '../cross-game';
import '../../styles/game-shell.css';
import '../_shared/game-shell-stage.css';
import '../_shared/arena-skin.css';
import './s4.css';
import '../_shared/sudoku-readability.css';
import { initArenaMatchHud } from '../_shared/arena-match-hud';
import { initI18n, mountHeader, toast } from '@tri-sites/design-system';
import {
  candidates,
  colOf,
  findConflicts,
  generatePuzzle,
  boxOf,
  rowOf,
  mulberry32,
  dailyPuzzle4x4,
  shanghaiDateKey,
  type Grid,
  type Puzzle,
} from './engine';
import { mountCompetition } from '../_shared/mp-client';
import { createSudokuAdapter } from '../_shared/mp-adapters/sudoku';
import { playSfx } from '../../shared/sfx';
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
  brandSub: 'Sudoku 4×4',
  brandSubKey: 'math_home.g_s4',
  mark: '▦',
  nav: [
    { labelKey: 'nav.home', href: '/' },
    { labelKey: 'nav.games', href: '/#games' },
    ],
});

type Mode = 'solo' | 'timed' | 'daily';

const TIMED_LIMIT = 45;
const MAX_MISTAKES = 3; // 累计 3 次错误即负

/* ─── 状态 ─── */
const st = {
  view: 'lobby' as 'lobby' | 'play',
  mode: 'solo' as Mode,
  puzzle: null as Puzzle | null,
  grid: new Array(16).fill(0) as Grid,
  filledBy: new Array(16).fill(0) as number[], // 1 玩家填（着色用）
  marks: Array.from({ length: 16 }, () => new Set<number>()), // pencil marks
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
  timedDealt: 0,
  timedStreak: 0,
  timedStartTs: 0,
};

let conflictCache: Set<number> = new Set();
/** 「选格」初始文案跟踪：resetBoard 写入，renderMatchChrome 判定是否重写（P2-5，9×9/6×6 同款） */
let pickFirstText = '';

const LS_BEST = 's4_best_v1';
const LS_DAILY = 's4_daily_v1';
const timer = createSudokuTimer({
  state: st,
  timedLimitSec: TIMED_LIMIT,
  soloClockStyle: 'mmss',
  onTimeout: () => resultDialog.endTimed(),
});
const resultDialog = createSudokuResultDialog({
  classPrefix: 's4',
  bestStorageKey: LS_BEST,
  dailyStorageKey: LS_DAILY,
  maxMistakes: MAX_MISTAKES,
  recordBestOnDaily: true,
  bestKeyFor: (mode) => mode,
  shanghaiDateKey,
  onRecordDaily: (sec) => recordDaily('sudoku-4x4', { durationSec: sec }),
  timedState: st,
  getSnapshot: () => ({ mode: st.mode, elapsed: st.elapsed, running: st.running }),
  onStopTimer: () => timer.stop(),
  canContinueTimed: () => st.mode === 'timed' && timer.withinTimedLimit() && Boolean(st.puzzle),
  onNextTimedDeal: () => {
    st.puzzle = newRoundPuzzle();
    st.timedDealt++;
    resetBoard(true);
    renderBoard();
    renderSide();
    timer.begin();
  },
  onRetryFromModal: () => startRound(),
  onRetryTimedFromModal: () => startRound(),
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
  maxNumber: 4,
  boxReasonKey: 'mg.sd_reason_box2',
  unreliablePolicy: 'skip-unreliable',
  rowOf,
  colOf,
  boxOf,
  getBoard: () => (st.puzzle ? { running: st.running, grid: st.grid, given: st.puzzle.puzzle, solution: st.puzzle.solution } : null),
  onSelect: (i) => { st.sel = i; },
  onRender: renderBoard,
  flashHint: (i) => flashCell(i, 'pulse', 900),
  notify: toast,
});

/* ═══ 模式选择页（独立 MPA 入口）═══ */
const LOBBY_URL = '/games/sudoku-4x4/lobby/';
const goLobby = (): void => {
  location.href = LOBBY_URL;
};

/* ═══ 退出守卫 + 沉浸态（24-game 第 1/4/6 轮范式 · 2026-10-03 接入）═══ */
const MATCH_GUARD_OPTS = { leaveCardId: 's4-leavecard', lobbyUrl: LOBBY_URL };
bindLeaveCard(MATCH_GUARD_OPTS);
bindSoundButton('s4-sound');
keepAudioAlive();

function enterMode(m: Mode): void {
  timer.stop();
  st.view = 'play';
  st.mode = m;
  document.querySelectorAll<HTMLButtonElement>('#tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === m));
  startRound();
  // 进对局统一入口
  enterMatchMode(MATCH_GUARD_OPTS);
  playSfx('start');
}

/* ═══ 开局 ═══ */
/* 🔴 横幅必须独立成函数：enterMode() 发生在 dict 异步就绪之前，
   直接把 i18nT() 的结果写进 DOM 会把裸 key 固化下来（RULES-FE-D.md #88/#133 同类）。
   字典就绪或语言切换后用 renderModeBanner() 重画。
   ⚠️ timed 的「已解/连对」由 tick() 每秒写入 #tmSolved/#tmStreak，
      所以标签与数值必须分开成节点，不能把整句拍平成字符串。 */
function renderModeBanner(): void {
  const inner = (() => {
    if (st.mode === 'timed') {
      return `<div class="b-title">${escHtml(i18nSafe('mg.sd_banner_timed', { limit: TIMED_LIMIT }))}</div>`
        + `<div class="b-sub">${escHtml(i18nSafe('mg.pyr_lbl_solved'))} <b id="tmSolved">${st.timedSolved}</b> · `
        + `${escHtml(i18nSafe('mg.pyr_lbl_streak'))} <b id="tmStreak">${st.timedStreak}</b> · `
        + `${escHtml(i18nSafe('mg.sd_mistakes_end', { max: MAX_MISTAKES }))}</div>`;
    }
    if (st.mode === 'daily') {
      return `<div class="b-title">📅 ${escHtml(i18nSafe('ml.mt_s4_daily'))} · ${escHtml(shanghaiDateKey())}</div>`
        + `<div class="b-sub">${escHtml(i18nSafe('mg.sd_banner_daily_sub'))}</div>`;
    }
    return `<div class="b-title">${escHtml(i18nSafe('mg.sd_banner_solo'))}</div>`
      + `<div class="b-sub">${escHtml(i18nSafe('mg.sd_banner_solo_sub'))}</div>`;
  })();
  banner(`<div class="banner${st.mode === 'timed' ? ' daily timed' : ''}"><div class="daily-top"><div class="daily-meta">${inner}</div></div></div>`);
}

function startRound(): void {
  timer.stop();
  st.undoStack.length = 0;
  if (st.mode === 'timed') {
    timer.startTimedWindow();
    st.timedSolved = 0;
    st.timedStreak = 0;
  }
  st.puzzle = newRoundPuzzle();
  renderModeBanner();
  resetBoard();
  renderBoard();
  renderSide();
  timer.begin();
}

/* 🔴 字典就绪前 enterMode() 已经把裸 key 写进 #modeBanner 了，
   这里补一次重画（alsoReady 默认 true 会同时覆盖 ready 与 change）。 */
onI18nChange(() => {
  renderModeBanner();
  renderSide();
  renderMatchChrome();
  syncSudokuToolLabels();
});
syncSudokuToolLabels();

let roundNonce = 0;
function newRoundPuzzle(): Puzzle {
  roundNonce = (roundNonce + 1) | 0;
  if (st.mode === 'daily') return dailyPuzzle4x4(shanghaiDateKey());
  return generatePuzzle(mulberry32((Date.now() ^ (roundNonce * 0x9e3779b9)) >>> 0));
}

function resetBoard(keepClock = false): void {
  const p = st.puzzle!;
  st.grid = p.puzzle.slice();
  st.filledBy = new Array(16).fill(0);
  st.marks = Array.from({ length: 16 }, () => new Set<number>());
  st.sel = -1;
  st.mistakes = 0;
  st.notes = false;
  $('notesBtn')!.classList.remove('on');
  timer.resetClock(keepClock);
  conflictCache = findConflicts(st.grid);
  pickFirstText = i18nT('mg.sg_pick_first');
  $('result')!.textContent = pickFirstText;
}

/** P2-5：仅在 result 还空、还是裸 key、或仍显示「选格」初始文案时才重写 ——
 *  字典就绪晚于玩家操作 / 切语言时，不得把 hint 输出、落子提示冲回初始文案。 */
function renderMatchChrome(): void {
  const cur = $('result')!.textContent ?? '';
  if (cur && !/^(mg|ml)\./.test(cur) && cur !== pickFirstText) return;
  pickFirstText = i18nT('mg.sg_pick_first');
  $('result')!.textContent = pickFirstText;
}

/* ═══ 棋盘渲染 ═══ */
function cellClass(i: number): string {
  const cls = ['c4cell'];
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

function renderBoard(): void {
  const el = $('s4board')!;
  if (!el.dataset.built) {
    let html = '';
    for (let r = 0; r < 4; r++) {
      html += `<div class="s4-row" role="row" aria-rowindex="${r + 1}">`;
      for (let c = 0; c < 4; c++) {
        const i = r * 4 + c;
        html += `<div class="c4cell" data-i="${i}" role="gridcell" tabindex="-1" aria-colindex="${c + 1}"></div>`;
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
    // 首次构建棋盘后注入 SVG 网格线覆盖层（2×2 宫粗线 + 细线），并监听尺寸/DPR 变化
    buildGridLines(el);
  }
  conflictCache = findConflicts(st.grid);
  el.querySelectorAll<HTMLElement>('.c4cell').forEach((c) => {
    const i = Number(c.dataset.i);
    const cls = cellClass(i);
    if (c.className !== cls) c.className = cls;
    let html: string;
    if (st.grid[i]) html = `<span>${st.grid[i]}</span>`;
    else if (st.marks[i].size) {
      let cells = '';
      for (let n = 1; n <= 4; n++) cells += `<i class="${st.marks[i].has(n) ? 'on' : ''}">${n}</i>`;
      html = `<div class="n4">${cells}</div>`;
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

/** 三级网格线的中间两级（细线 + 2×2 宫粗线），SVG crispEdges 按 1/dpr 折算物理像素；
 *  外框最粗一级由 .s4-board 的 CSS border 承担。ResizeObserver + matchMedia(resolution) 监听重建。 */
function buildGridLines(board: HTMLElement): void {
  const build = (): void => {
    const old = board.querySelector('.grid-lines');
    if (old) old.remove();
    const dpr = window.devicePixelRatio || 1;
    const W = board.clientWidth;
    if (!W) return;
    const cell = W / 4;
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
      r.setAttribute('class', cls); // 颜色由 CSS token 驱动（.l-cell / .l-box），主题切换免重建
      svg.appendChild(r);
    };
    for (let i = 1; i <= 3; i++) {
      // 2×2 宫线：i=2（第 2 格后）为粗线，其余为细线
      const box = i % 2 === 0;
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

/* ═══ 侧栏实时刷新 + 数字键盘剩余计数 ═══ */
function updateSideStats(): void {
  const filled = $('statFilled');
  if (filled) filled.textContent = `${st.grid.filter((v) => v).length}/16`;
  const lv = $('sideLives');
  if (lv) [...lv.children].forEach((el, idx) => (el as HTMLElement).classList.toggle('off', idx < st.mistakes));
  updatePad();
}

function updatePad(): void {
  const pad = $('s4pad');
  if (!pad) return;
  pad.querySelectorAll<HTMLButtonElement>('.pk[data-v]').forEach((b) => {
    const v = Number(b.dataset.v);
    const left = 4 - st.grid.filter((x) => x === v).length;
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
   renderBoard 已把「选中格 tabindex=0 / 其余=-1」同步好。此前缺口是
   选中格移动后 DOM 焦点没跟随（键盘/读屏用户跟不上），且缺 aria-selected。
   补 focusCell：点击或方向键 setSel 后把焦点落到选中格，全程键盘可操作。 */
function focusCell(i: number): void {
  if (i < 0) return;
  const c = $('s4board')!.querySelector<HTMLElement>(`.c4cell[data-i="${i}"]`);
  if (c) c.focus();
}

/* ═══ 填数 / 笔记 ═══ */
let padNudgeAt = 0;
function nudgePick(): void {
  const now = Date.now();
  if (now - padNudgeAt < 2000) return;
  padNudgeAt = now;
  toast(i18nT('mg.sg_pick_cell'));
}

/** 落子/错误的一次性动效（直接挂 class，下一次 renderBoard 自然移除） */
function flashCell(i: number, cls: string, ms: number): void {
  const el = $('s4board')!.querySelector<HTMLElement>(`.c4cell[data-i="${i}"]`);
  if (!el) return;
  el.classList.add(cls);
  window.setTimeout(() => el.classList.remove(cls), ms);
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
  if (st.puzzle!.puzzle[i]) return;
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
    return;
  }
  // 正确
  pushUndo(i);
  st.grid[i] = v;
  st.filledBy[i] = 1;
  st.marks[i].clear();
  // 填对后自动跳到下一空格，连解提速
  let nx = -1;
  for (let k = 1; k <= 16; k++) {
    const j = (i + k) % 16;
    if (st.grid[j] || st.puzzle!.puzzle[j]) continue;
    nx = j;
    break;
  }
  st.sel = nx >= 0 ? nx : i;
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
  if (st.mode === 'timed') resultDialog.winTimed();
  else resultDialog.winSoloDaily();
}

/* ═══ 侧栏 ═══ */
function renderSide(): void {
  const el = $('side')!;
  const p = st.puzzle;
  const filled = st.grid.filter((v) => v).length;
  const holes = p ? p.holes.length : 0;
  let bestRow = '';
  if (st.mode !== 'timed') {
    const b = readJSON<Record<string, number>>(LS_BEST, {});
    const label = st.mode === 'daily' ? i18nT('mg.sd_panel_daily') : i18nT('mg.sd_lbl_solo_short');
    bestRow =
      `<div class="panel"><h3>${escHtml(i18nT('mg.sd_panel_best_time'))}</h3>` +
      `<div class="stat-row"><span>${escHtml(label)}</span><b>${b[st.mode] ? escHtml(fmt(b[st.mode])) : '—'}</b></div>` +
      '</div>';
  }
  el.innerHTML =
    `<div class="panel"><h3>${escHtml(i18nT('mg.sd_panel_grid_status'))}</h3>` +
    `<div class="stat-row"><span>${escHtml(i18nT('mg.sd_lbl_cells_filled'))}</span><b id="statFilled">${filled}/16</b></div>` +
    `<div class="stat-row"><span>${escHtml(i18nT('mg.sd_lbl_empty'))}</span><b>${holes}</b></div>` +
    `<div class="stat-row"><span>${escHtml(i18nT('mg.sd_lbl_mistakes'))}</span><span class="lives" id="sideLives"><i class="${st.mistakes < 1 ? '' : 'off'}"></i><i class="${st.mistakes < 2 ? '' : 'off'}"></i><i class="${st.mistakes < 3 ? '' : 'off'}"></i></span></div>` +
    `<div class="hint-step"><b>·</b><span>${escHtml(i18nT('mg.sd_hint_click4'))}</span></div></div>` +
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

bindSudokuPadControls({ padId: 's4pad', onUndo: undo, onErase: erase, onToggleNotes: toggleNotes, onPlace: place });

$('backLobby')!.addEventListener('click', () => exitMatchToLobby(MATCH_GUARD_OPTS));
bindSudokuToolButtons({ onNew: startRound, onAuto: autoMarks, onHint: giveHint });

bindSudokuKeyboard({
  maxNumber: 4,
  size: 4,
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

/* ═══ boot：深链 ?mode= ═══ */
const isMode = (x: string): x is Mode => x === 'solo' || x === 'timed' || x === 'daily';
const qs = new URLSearchParams(location.search);
const modeFromUrl = qs.get('mode') || '';

// 好友对战 / 随机匹配 → 走通用竞赛外壳（CF DO 路径，worker 端出题）
if (modeFromUrl === 'battle' || modeFromUrl === 'random' || (new URLSearchParams(location.search).get('room') || '').trim()) {
  mountCompetition({
    adapter: createSudokuAdapter({ gameType: 'sudoku-4x4', label: 'Sudoku 4×4', size: 4, rounds: 3, timeLimit: 240 }),
    tabsEl: document.querySelector('#tabs') as HTMLElement | null,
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
initArenaMatchHud({ game: 's4', leaveCardId: 's4-leavecard', soundBtnId: 's4-sound', titleKey: 'math_home.g_s4', lobbyUrl: '/games/sudoku-4x4/lobby/' });
