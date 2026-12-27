/**
 * E4-02 sudoku-kit · 胜负结算弹层与 overlay 挂载（9×9 / 6×6 / 4×4 共用）
 * 差异参数显式经 options 传入，不写死尺寸分支：
 * - classPrefix：'s9' | 's6' | 's4'（保留各盘既有 verdict/scores/acts/newbest 类名）
 * - recordBestOnDaily：4×4 为 true（daily 也更新按 mode 记的 best），9×9/6×6 为 false
 * - bestKeyFor：9×9/6×6 solo 按难度 key，4×4 按 mode key
 * - onRetryTimedFromModal：9×9/6×6 重开前清零 solved/streak，4×4 直接 startRound
 */
import { i18nT, escHtml } from '../i18n-t.ts';
import { formatSudokuSec } from './timer.ts';

export const readSudokuStore = <T>(k: string, fb: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fb;
  } catch {
    return fb;
  }
};

export const writeSudokuStore = (k: string, v: unknown): void => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch { /* ignore */ }
};

export interface SudokuTimedScoreState {
  timedSolved: number;
  timedStreak: number;
  timedDealt: number;
}

export interface SudokuResultDialogOptions {
  classPrefix: string;
  bestStorageKey: string;
  dailyStorageKey: string;
  maxMistakes: number;
  recordBestOnDaily: boolean;
  bestKeyFor: (mode: 'solo' | 'daily', diff?: string) => string;
  shanghaiDateKey: () => string;
  onRecordDaily: (durationSec: number) => void;
  timedState: SudokuTimedScoreState;
  getSnapshot: () => { mode: 'solo' | 'daily' | 'timed'; diff?: string; elapsed: number; running: boolean };
  onStopTimer: () => void;
  canContinueTimed: () => boolean;
  onNextTimedDeal: () => void;
  onRetryFromModal: () => void;
  onRetryTimedFromModal: () => void;
  onGoLobby: () => void;
  overlayId?: string;
  modalId?: string;
  resultId?: string;
  statusId?: string;
}

export interface SudokuResultDialog {
  show: (html: string, bind: () => void) => void;
  hide: () => void;
  isOpen: () => boolean;
  bindOverlayDismiss: () => () => void;
  winSoloDaily: () => void;
  endMistakes: () => void;
  winTimed: () => void;
  endTimed: () => void;
}

const $el = (id: string): HTMLElement | null => document.getElementById(id);

export function createSudokuResultDialog(opts: SudokuResultDialogOptions): SudokuResultDialog {
  const overlayId = opts.overlayId ?? 'overlay';
  const modalId = opts.modalId ?? 'modal';
  const resultId = opts.resultId ?? 'result';
  const statusId = opts.statusId ?? 'stMain';
  const p = opts.classPrefix;

  const hide = (): void => {
    $el(overlayId)?.classList.remove('show');
  };
  const isOpen = (): boolean => $el(overlayId)?.classList.contains('show') ?? false;
  const show = (html: string, bind: () => void): void => {
    const m = $el(modalId);
    const ov = $el(overlayId);
    if (!m || !ov) return;
    m.innerHTML = html;
    ov.classList.add('show');
    bind();
  };
  const bindPair = (optsBind: { onPrimary: () => void }): void => {
    const again = document.getElementById('mAgain') as HTMLButtonElement | null;
    const lobby = document.getElementById('mLobby') as HTMLButtonElement | null;
    if (again) again.onclick = () => { hide(); optsBind.onPrimary(); };
    if (lobby) lobby.onclick = () => { hide(); opts.onGoLobby(); };
  };
  const actsHtml = (primaryKey: string): string =>
    `<div class="${p}-acts"><button class="btn primary" id="mAgain">${escHtml(i18nT(primaryKey))}</button>`
    + `<button class="btn ghost" id="mLobby">${escHtml(i18nT('mg.shared_lobby'))}</button></div>`;

  return {
    show,
    hide,
    isOpen,
    bindOverlayDismiss() {
      const ov = $el(overlayId);
      const handler = (e: Event): void => {
        if (e.target === $el(overlayId)) hide();
      };
      ov?.addEventListener('click', handler);
      return () => ov?.removeEventListener('click', handler);
    },

    winSoloDaily() {
      const snap = opts.getSnapshot();
      const t = snap.elapsed;
      const mode = snap.mode === 'daily' ? 'daily' : 'solo';
      let bestBadge = '';
      if (mode === 'solo' || opts.recordBestOnDaily) {
        const b = readSudokuStore<Record<string, number>>(opts.bestStorageKey, {});
        const k = opts.bestKeyFor(mode, snap.diff);
        if (!b[k] || t < b[k]) {
          b[k] = Math.round(t * 10) / 10;
          writeSudokuStore(opts.bestStorageKey, b);
          bestBadge = `<div class="${p}-newbest">${escHtml(i18nT('mg.sd_newbest'))}</div>`;
        }
      }
      let extra = bestBadge;
      if (mode === 'daily') {
        const dk = opts.shanghaiDateKey();
        const d = readSudokuStore<Record<string, number>>(opts.dailyStorageKey, {});
        if (!d[dk]) {
          d[dk] = Math.round(t * 10) / 10;
          writeSudokuStore(opts.dailyStorageKey, d);
          opts.onRecordDaily(t);
          extra = `<div class="${p}-newbest">${escHtml(i18nT('mg.sd_daily_logged'))}</div>`;
        } else {
          extra = `<div class="${p}-newbest">${escHtml(i18nT('mg.sd_daily_already'))}</div>`;
        }
      }
      const resEl = $el(resultId);
      if (resEl) resEl.innerHTML = `${i18nT('mg.sd_solved_in_html', { time: escHtml(formatSudokuSec(t)) })}${extra}`;
      show(
        `<div class="${p}-verdict">${escHtml(i18nT('mg.sd_verdict_complete'))}</div>`
          + `<div class="${p}-scores"><div class="me num">${formatSudokuSec(t)}<small>${escHtml(i18nT('mg.sd_lbl_your_time'))}</small></div></div>`
          + extra + actsHtml('mg.shared_new_grid'),
        () => bindPair({ onPrimary: opts.onRetryFromModal }),
      );
    },

    endMistakes() {
      if (!opts.getSnapshot().running) return;
      opts.onStopTimer();
      const stEl = $el(statusId);
      if (stEl) stEl.innerHTML = i18nT('mg.sg_too_many_mistakes');
      show(
        `<div class="${p}-verdict">${escHtml(i18nT('mg.sd_verdict_out_of_lives'))}</div>`
          + `<div class="${p}-scores"><div class="op num">${opts.maxMistakes}<small>${escHtml(i18nT('mg.sd_lbl_mistakes'))}</small></div></div>`
          + actsHtml('mg.sd_btn_try_again'),
        () => bindPair({ onPrimary: opts.onRetryFromModal }),
      );
    },

    winTimed() {
      const ts = opts.timedState;
      ts.timedSolved++;
      ts.timedStreak++;
      window.setTimeout(() => {
        if (opts.canContinueTimed()) {
          opts.onNextTimedDeal();
          const resEl = $el(resultId);
          if (resEl) {
            resEl.innerHTML = escHtml(i18nT('mg.sd_timed_next_streak', {
              n: ts.timedSolved,
              streak: ts.timedStreak,
            }));
          }
        }
      }, 1500);
      const resEl = $el(resultId);
      if (resEl) {
        resEl.innerHTML = i18nT('mg.sd_timed_next_incoming_html', {
          n: ts.timedSolved,
          time: escHtml(formatSudokuSec(opts.getSnapshot().elapsed)),
        });
      }
    },

    endTimed() {
      opts.onStopTimer();
      const stEl = $el(statusId);
      if (stEl) stEl.innerHTML = i18nT('mg.sg_timeout');
      const ts = opts.timedState;
      const unsolved = Math.max(0, ts.timedDealt - ts.timedSolved);
      show(
        `<div class="${p}-verdict">${escHtml(i18nT('mg.sd_verdict_timeup'))}</div>`
          + `<div class="${p}-scores"><div class="me num">${ts.timedSolved}<small>${escHtml(i18nT('mg.sd_lbl_solved'))}</small></div>`
          + `<div class="op num">${ts.timedStreak}<small>${escHtml(i18nT('mg.sd_lbl_best_streak'))}</small></div>`
          + `<div class="op num">${unsolved}<small>${escHtml(i18nT('mg.sd_lbl_unsolved'))}</small></div></div>`
          + actsHtml('mg.sd_btn_run_again'),
        () => bindPair({ onPrimary: opts.onRetryTimedFromModal }),
      );
    },
  };
}
