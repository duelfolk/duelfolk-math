/**
 * E4-02 sudoku-kit · 计时与限时连解时钟（9×9 / 6×6 / 4×4 共用）
 * 差异参数显式经 options 传入：
 * - soloClockStyle：'mmss'（9×9 / 4×4 的 m:ss）或 'tenths'（6×6 的 x.xs）
 * - timedLimitSec：限时模式整场窗口秒数（当前三盘均 45）
 * - onTimeout：倒计时归零回调（由入口绑定到 result-dialog.endTimed）
 */

export interface SudokuClockState {
  running: boolean;
  startTs: number;
  elapsed: number;
  timer: number | null;
  timedStartTs: number;
  timedSolved: number;
  timedDealt: number;
  timedStreak: number;
  mode: string;
}

export interface SudokuTimerOptions<S extends SudokuClockState> {
  state: S;
  timedLimitSec: number;
  soloClockStyle: 'mmss' | 'tenths';
  onTimeout: () => void;
  stMainId?: string;
  tmSolvedId?: string;
  tmStreakId?: string;
}

export interface SudokuTimer {
  stop: () => void;
  begin: () => void;
  tick: () => void;
  resetClock: (keepClock?: boolean) => void;
  startTimedWindow: () => void;
  withinTimedLimit: () => boolean;
}

export const formatSudokuSec = (sec: number): string => `${sec.toFixed(1)}s`;

export const formatSudokuClock = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function createSudokuTimer<S extends SudokuClockState>(opts: SudokuTimerOptions<S>): SudokuTimer {
  const s = opts.state;
  const stMainId = opts.stMainId ?? 'stMain';
  const tmSolvedId = opts.tmSolvedId ?? 'tmSolved';
  const tmStreakId = opts.tmStreakId ?? 'tmStreak';

  const tick = (): void => {
    if (!s.running) return;
    s.elapsed = (Date.now() - s.startTs) / 1000;
    const main = document.getElementById(stMainId);
    if (s.mode === 'timed') {
      const left = Math.max(0, opts.timedLimitSec - (Date.now() - s.timedStartTs) / 1000);
      if (main) main.innerHTML = `⏱ <b>${left.toFixed(1)}s</b> · ✅ ${s.timedSolved}`;
      const tms = document.getElementById(tmSolvedId);
      if (tms) tms.textContent = String(s.timedSolved);
      const tmsk = document.getElementById(tmStreakId);
      if (tmsk) tmsk.textContent = String(s.timedStreak);
      if (left <= 0) opts.onTimeout();
    } else if (main) {
      const label = opts.soloClockStyle === 'mmss' ? formatSudokuClock(s.elapsed) : formatSudokuSec(s.elapsed);
      main.innerHTML = `⏱ <b>${label}</b>`;
    }
  };

  return {
    stop() {
      if (s.timer !== null) window.clearInterval(s.timer);
      s.timer = null;
      s.running = false;
    },
    begin() {
      if (s.timer !== null) window.clearInterval(s.timer);
      s.timer = window.setInterval(tick, 100);
      tick();
    },
    tick,
    resetClock(keepClock = false) {
      if (!keepClock) {
        s.elapsed = 0;
        s.startTs = Date.now();
      }
      s.running = true;
    },
    startTimedWindow() {
      s.timedStartTs = Date.now();
      s.timedDealt = 1;
    },
    withinTimedLimit() {
      return (Date.now() - s.timedStartTs) / 1000 < opts.timedLimitSec;
    },
  };
}
