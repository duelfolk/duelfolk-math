/**
 * E4-02 sudoku-kit · 对局辅助控件（自动候选 / 逻辑提示 / 新盘与工具按钮 / 数字键盘与快捷键）
 * 差异全部经显式 option 传入：
 * - maxNumber（9 / 6 / 4）、boxReasonKey（mg.sd_reason_box3 / mg.sd_reason_box2）
 * - unreliablePolicy：'keep-or-random'（9×9/6×6 原兜底语义）| 'skip-unreliable'（4×4 宁缺毋滥）
 * - flashHint：4×4 提示格 pulse 动效；9×9/6×6 不传
 */
import { i18nT } from '../i18n-t.ts';

export interface SudokuHintBoardState {
  running: boolean;
  grid: number[];
  given: number[];
  solution: number[];
}

export interface SudokuHintRuleConfig {
  maxNumber: number;
  boxReasonKey: string;
  unreliablePolicy: 'keep-or-random' | 'skip-unreliable';
  rowOf: (i: number) => number;
  colOf: (i: number) => number;
  boxOf: (i: number) => number;
}

export const sudokuCandidatesOf = (
  grid: number[],
  i: number,
  maxNumber: number,
  rowOf: (i: number) => number,
  colOf: (i: number) => number,
  boxOf: (i: number) => number,
): number[] => {
  const used = new Set<number>();
  for (let j = 0; j < grid.length; j++) {
    if (j === i || !grid[j]) continue;
    if (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i)) used.add(grid[j]);
  }
  return Array.from({ length: maxNumber }, (_, k) => k + 1).filter((v) => !used.has(v));
};

export function computeSudokuHint(
  board: SudokuHintBoardState,
  rules: SudokuHintRuleConfig,
  random: () => number = Math.random,
): { best: number; cands: number[] } | null {
  const { grid, given, solution } = board;
  const empties = grid.map((_, i) => i).filter((i) => !grid[i] && !given[i]);
  if (!empties.length) return null;
  const candsAt = (i: number): number[] =>
    sudokuCandidatesOf(grid, i, rules.maxNumber, rules.rowOf, rules.colOf, rules.boxOf);

  let best = -1;
  let cands: number[] = [];
  for (const i of empties) {
    const c = candsAt(i);
    if (c.length === 1) {
      best = i;
      cands = c;
      break;
    }
  }
  if (best < 0) {
    let min = rules.maxNumber + 1;
    for (const i of empties) {
      const c = candsAt(i);
      if (c.length && c.length < min) {
        min = c.length;
        best = i;
        cands = c;
      }
    }
  }

  if (rules.unreliablePolicy === 'skip-unreliable') {
    if (best < 0 || !cands.length) return null;
    if (cands[0] !== solution[best]) {
      const honest = empties.find((i) => {
        const c = candsAt(i);
        return c.length === 1 && c[0] === solution[i];
      });
      if (honest === undefined) return null;
      best = honest;
      cands = [solution[best]];
    }
    return { best, cands };
  }

  if (best >= 0 && cands.length && cands[0] !== solution[best]) {
    const honest = empties.find((i) => {
      const c = candsAt(i);
      return c.length === 1 && c[0] === solution[i];
    });
    if (honest !== undefined) {
      best = honest;
      cands = [solution[best]];
    }
  }
  if (best < 0) {
    best = empties[Math.floor(random() * empties.length)];
    cands = [solution[best]];
  }
  return { best, cands };
}

export function nakedSudokuReason(
  grid: number[],
  i: number,
  n: number,
  rules: Pick<SudokuHintRuleConfig, 'maxNumber' | 'boxReasonKey' | 'rowOf' | 'colOf' | 'boxOf'>,
): string {
  const unitVals = (pred: (j: number) => boolean): Set<number> =>
    new Set(grid.map((_, j) => j).filter((j) => j !== i && pred(j) && grid[j]).map((j) => grid[j]));
  const onlyMissing = (s: Set<number>): boolean => {
    for (let v = 1; v <= rules.maxNumber; v++) {
      if (v === n) { if (s.has(v)) return false; }
      else if (!s.has(v)) return false;
    }
    return true;
  };
  if (onlyMissing(unitVals((j) => rules.rowOf(j) === rules.rowOf(i)))) return i18nT('mg.sd_reason_row', { n: rules.rowOf(i) + 1 });
  if (onlyMissing(unitVals((j) => rules.colOf(j) === rules.colOf(i)))) return i18nT('mg.sd_reason_col', { n: rules.colOf(i) + 1 });
  if (onlyMissing(unitVals((j) => rules.boxOf(j) === rules.boxOf(i)))) return i18nT(rules.boxReasonKey);
  return i18nT('mg.sd_reason_nearby');
}

export interface SudokuAutoActionDeps {
  isRunning: () => boolean;
  getGiven: () => number[] | null;
  grid: () => number[];
  candidatesFor: (i: number) => number[];
  pushUndo: (i: number) => void;
  setMarks: (i: number, marks: Set<number>) => void;
  onRender: () => void;
  notify: (msg: string) => void;
}

export function createSudokuAutoAction(deps: SudokuAutoActionDeps): () => void {
  return () => {
    const given = deps.getGiven();
    if (!deps.isRunning() || !given) return;
    const grid = deps.grid();
    let n = 0;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] || given[i]) continue;
      deps.pushUndo(i);
      deps.setMarks(i, new Set(deps.candidatesFor(i)));
      n++;
    }
    deps.onRender();
    deps.notify(n ? i18nT('mg.sd_toast_candidates', { n }) : i18nT('mg.sd_toast_committed'));
  };
}

export interface SudokuHintActionDeps extends SudokuHintRuleConfig {
  getBoard: () => SudokuHintBoardState | null;
  onSelect: (i: number) => void;
  onRender: () => void;
  flashHint?: (i: number) => void;
  notify: (msg: string) => void;
  random?: () => number;
}

export function createSudokuHintAction(deps: SudokuHintActionDeps): () => void {
  return () => {
    const board = deps.getBoard();
    if (!board || !board.running) return;
    const hit = computeSudokuHint(board, deps, deps.random);
    if (!hit) return;
    const { best, cands } = hit;
    deps.onSelect(best);
    deps.onRender();
    deps.flashHint?.(best);
    if (cands.length === 1) {
      deps.notify(i18nT('mg.sd_hint_must_be', {
        row: deps.rowOf(best) + 1,
        col: deps.colOf(best) + 1,
        value: cands[0],
        reason: nakedSudokuReason(board.grid, best, cands[0], deps),
      }));
    } else {
      deps.notify(i18nT('mg.sd_hint_only_fit', {
        row: deps.rowOf(best) + 1,
        col: deps.colOf(best) + 1,
        cands: cands.join(' / '),
      }));
    }
  };
}

const onClick = (id: string, fn: () => void): (() => void) => {
  const el = document.getElementById(id);
  if (!el) return () => {};
  const h = (): void => fn();
  el.addEventListener('click', h);
  return () => el.removeEventListener('click', h);
};

export function bindSudokuToolButtons(opts: {
  onNew: () => void;
  onAuto: () => void;
  onHint: () => void;
  newBtnId?: string;
  autoBtnId?: string;
  hintBtnId?: string;
}): () => void {
  const offs = [
    onClick(opts.newBtnId ?? 'newBtn', opts.onNew),
    onClick(opts.autoBtnId ?? 'autoBtn', opts.onAuto),
    onClick(opts.hintBtnId ?? 'hintBtn', opts.onHint),
  ];
  return () => offs.forEach((off) => off());
}

export function bindSudokuPadControls(opts: {
  padId: string;
  onUndo: () => void;
  onErase: () => void;
  onToggleNotes: () => void;
  onPlace: (v: number) => void;
}): () => void {
  const pad = document.getElementById(opts.padId);
  if (!pad) return () => {};
  const h = (e: Event): void => {
    const b = (e.target as HTMLElement | null)?.closest?.('button') as HTMLButtonElement | null;
    if (!b) return;
    if (b.dataset.act === 'undo') opts.onUndo();
    else if (b.dataset.act === 'erase') opts.onErase();
    else if (b.dataset.act === 'notes') opts.onToggleNotes();
    else if (b.dataset.v) opts.onPlace(Number(b.dataset.v));
  };
  pad.addEventListener('click', h);
  return () => pad.removeEventListener('click', h);
}

export function bindSudokuKeyboard(opts: {
  maxNumber: number;
  size: number;
  getView: () => string;
  getSel: () => number;
  setSel: (i: number) => void;
  rowOf: (i: number) => number;
  colOf: (i: number) => number;
  onPlace: (v: number) => void;
  onErase: () => void;
  onToggleNotes: () => void;
  onRender: () => void;
  isModalOpen: () => boolean;
  onCloseModal: () => void;
  onExitLobby: () => void;
  target?: Window;
}): () => void {
  const target = opts.target ?? window;
  const moveSel = (dr: number, dc: number): void => {
    const sel = opts.getSel();
    let r = sel >= 0 ? opts.rowOf(sel) : 0;
    let c = sel >= 0 ? opts.colOf(sel) : 0;
    r = (r + dr + opts.size) % opts.size;
    c = (c + dc + opts.size) % opts.size;
    opts.setSel(r * opts.size + c);
    opts.onRender();
  };
  const h = (e: KeyboardEvent): void => {
    if (opts.getView() !== 'play') return;
    if (e.key >= '1' && e.key <= String(opts.maxNumber)) opts.onPlace(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete') opts.onErase();
    else if (e.key === 'n' || e.key === 'N') opts.onToggleNotes();
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      moveSel(
        e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0,
        e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0,
      );
    } else if (e.key === 'Escape') {
      if (opts.isModalOpen()) opts.onCloseModal();
      else opts.onExitLobby();
    }
  };
  target.addEventListener('keydown', h);
  return () => target.removeEventListener('keydown', h);
}
