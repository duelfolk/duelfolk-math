/**
 * E4-03 · 24 点单人模式循环（每日挑战 5 题×60s + 限时练习 60s）。
 * 从 index.ts 抽离模式流程，DOM id 与接口契约完全不变；通过注入回调与主入口协作。
 */

import { toast } from '@tri-sites/design-system';
import { markDailyDone, markGamePlayed } from '../cross-game';
import { i18nT } from '../_shared/i18n-t';
import { openShareOverlay } from './share';
import {
  dailyKeyStr,
  generate24Puzzle,
  hashString,
  normalize24,
  SeededRandom,
  shanghaiDateKey,
  solve,
  type Difficulty,
} from './engine';
import {
  dailyBannerHtml,
  dailyBoardRowsHtml,
  dailyPreStartHtml,
  fmtClock,
  timedBannerHtml,
  type DailyRankRow,
} from './render';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

const DAILY_N = 5;
const DAILY_WINDOW = 60;
const DAILY_DIFFS: Difficulty[] = ['easy', 'easy', 'standard', 'standard', 'hard'];
const diffForIndex = (i: number): Difficulty => DAILY_DIFFS[i % DAILY_DIFFS.length];
const TIMED_LIMIT = 60;

function seedFromDateKey(dk: string): number {
  const y = parseInt(dk.slice(0, 4), 10);
  const m = parseInt(dk.slice(4, 6), 10);
  const d = parseInt(dk.slice(6, 8), 10);
  return (y * 10000 + m * 100 + d) * 1000 + (hashString('24-game') % 1000);
}

export interface SoloLoopDeps {
  deal: (cards?: number[]) => void;
  renderSide: () => void;
  enterMatchMode: () => void;
  disarmBackGuard: () => void;
  setMode: (m: string) => void;
  getFormula: () => string;
  getNumbers: () => number[];
  getCombo: () => number;
  bumpCombo: () => void;
  skipScore: () => void;
  getProfileAvatar: () => string | null;
}

interface DailyAnswerResp {
  ok?: boolean;
  correct?: boolean;
  already?: boolean;
  timeout?: boolean;
  q?: number;
  elapsed?: number;
  done?: boolean;
  total?: number | null;
  rank?: { position: number; count: number; total: number | null } | null;
  times?: (number | null)[];
  leftSec?: number;
  error?: string;
}

export function createSoloLoop(deps: SoloLoopDeps) {
  const daily = {
    active: false,
    started: false,
    canSubmit: false,
    total: DAILY_N,
    idx: 0,
    limit: DAILY_WINDOW,
    timeLeft: DAILY_WINDOW,
    solved: 0,
    times: [] as (number | null)[],
    puzzles: [] as { idx: number; diff: Difficulty; cards: number[] }[],
    submits: [] as ({ solved: boolean; solution: string | null; time: number } | null)[],
    curDiff: 'standard' as Difficulty,
    key: '',
    dateKey: '',
    session: '',
    startTs: 0,
    qStartTs: 0,
    _iv: null as number | null,
  };
  let dailySeedVal = 0;
  let identityReady = false;
  let dailyFetching = false;

  const timed = {
    active: false,
    limit: TIMED_LIMIT,
    timeLeft: TIMED_LIMIT,
    solved: 0,
    best: 0,
    _iv: null as number | null,
  };

  const genSession = () => Math.random().toString(36).slice(2, 10);

  const dailyCompletedToday = () => {
    try {
      return JSON.parse(localStorage.getItem('twentyfour_daily') || '{}')[shanghaiDateKey()] === true;
    } catch {
      return false;
    }
  };

  function dailyComplete(): void {
    const o: Record<string, boolean> = {};
    try {
      Object.assign(o, JSON.parse(localStorage.getItem('twentyfour_daily') || '{}'));
    } catch {
      /* ignore */
    }
    o[shanghaiDateKey()] = true;
    try { localStorage.setItem('twentyfour_daily', JSON.stringify(o)); } catch {}
  }

  function renderDailyPreStart(): void {
    $('modeBanner')!.innerHTML = dailyPreStartHtml(daily.key, DAILY_DIFFS, DAILY_N, DAILY_WINDOW);
    $('cards')!.innerHTML = Array.from({ length: 4 }, () => '<div class="cb"><span class="cb-q">?</span></div>').join('');
    const resultEl = $('result')!;
    resultEl.className = 'result';
    resultEl.textContent = i18nT('mg.g24_ready_daily');
    const sb = $('dbStart');
    if (sb) sb.addEventListener('click', () => { void beginDaily(); });
  }

  function startDaily(): void {
    daily.active = true;
    daily.total = DAILY_N;
    daily.limit = DAILY_WINDOW;
    daily.idx = 0;
    daily.solved = 0;
    daily.times = [];
    daily.submits = [];
    daily.puzzles = [];
    daily.session = genSession();
    daily.key = dailyKeyStr();
    daily.dateKey = shanghaiDateKey();
    dailySeedVal = seedFromDateKey(daily.dateKey);
    daily.started = false;
    daily.canSubmit = false;
    daily.qStartTs = 0;

    $('diffPick')!.style.display = 'none';
    $('hintBtn')!.style.display = 'none';
    $('answerBtn')!.style.display = '';
    $('enterBtn')!.classList.add('hidden');
    $('newBtn')!.classList.add('hidden');

    deps.disarmBackGuard();
    renderDailyPreStart();
    deps.renderSide();
  }

  function stopDaily(): void {
    daily.active = false;
    if (daily._iv) window.clearInterval(daily._iv);
    daily._iv = null;
  }

  async function ensureIdentity(): Promise<boolean> {
    if (identityReady) return true;
    try {
      const res = await fetch('/api/account/me', { credentials: 'include' });
      if (res.ok) {
        identityReady = true;
        return true;
      }
    } catch {
      /* 离线 */
    }
    return false;
  }

  async function loadDailyPuzzles(): Promise<boolean> {
    try {
      if (!(await ensureIdentity())) return false;
      const res = await fetch(`/api/daily24/puzzle?d=${daily.dateKey}`, { credentials: 'include' });
      if (!res.ok) return false;
      const data = await res.json();
      const raw: unknown = data.puzzles;
      if (!Array.isArray(raw) || raw.length !== DAILY_N) return false;
      const mapped = raw.map((cards: unknown, i: number) => ({
        idx: i,
        diff: DAILY_DIFFS[i] || ('standard' as Difficulty),
        cards: (Array.isArray(cards) ? cards : []).map(Number),
      }));
      if (mapped.some((p) => p.cards.length !== 4 || p.cards.some((n) => !Number.isFinite(n)))) return false;
      daily.puzzles = mapped;
      daily.times = Array.isArray(data.times) ? (data.times as (number | null)[]) : [];
      daily.limit = Number(data.windowSec) > 0 ? Number(data.windowSec) : DAILY_WINDOW;
      daily.timeLeft = daily.limit;
      daily.canSubmit = true;
      return true;
    } catch {
      return false;
    }
  }

  function buildLocalPuzzles(): void {
    daily.puzzles = [];
    for (let i = 0; i < DAILY_N; i++) {
      const diff = diffForIndex(i);
      const rng = SeededRandom(dailySeedVal + i * 7919 + 1);
      let cards = generate24Puzzle(rng, diff);
      let guard = 0;
      while (!solve(cards.map((n) => ({ value: n, expr: String(n) }))) && guard++ < 80) cards = generate24Puzzle(rng, diff);
      daily.puzzles.push({ idx: i, diff, cards });
    }
    daily.times = [];
    daily.limit = DAILY_WINDOW;
    daily.timeLeft = DAILY_WINDOW;
    daily.canSubmit = false;
  }

  async function beginDaily(): Promise<void> {
    if (!daily.active || daily.started || dailyFetching) return;
    dailyFetching = true;
    const sb = $('dbStart') as HTMLButtonElement | null;
    if (sb) {
      sb.disabled = true;
      sb.textContent = i18nT('mg.gs_fetching');
    }
    const online = await loadDailyPuzzles();
    if (!online) buildLocalPuzzles();
    dailyFetching = false;
    if (!daily.active) return;
    if (!online) toast(i18nT('mg.gs_offline_board'));
    daily.started = true;
    daily.startTs = Date.now();
    daily.qStartTs = Date.now();
    deps.renderSide();
    dealDailyPuzzle();
  }

  function renderDailyBanner(): void {
    $('modeBanner')!.innerHTML = dailyBannerHtml(daily);
  }

  function dealDailyPuzzle(): void {
    const p = daily.puzzles[daily.idx];
    if (!p) return;
    daily.curDiff = p.diff;
    if (!daily.qStartTs) daily.qStartTs = Date.now();
    renderDailyBanner();
    deps.deal(p.cards);
    startDailyTimer();
  }

  function startDailyTimer(): void {
    if (daily._iv) window.clearInterval(daily._iv);
    if (!daily.qStartTs) daily.qStartTs = Date.now();
    const tick = () => {
      if (!daily.active) return;
      daily.timeLeft = Math.max(0, daily.limit - (Date.now() - daily.qStartTs) / 1000);
      updateDailyClock();
      if (daily.timeLeft <= 0) {
        if (daily._iv) window.clearInterval(daily._iv);
        daily._iv = null;
        void dailyTimeUp();
      }
    };
    tick();
    daily._iv = window.setInterval(tick, 200);
    deps.enterMatchMode();
  }

  function updateDailyClock(): void {
    const f = $('dbTimerFill');
    const c = $('dbClock');
    if (!f || !c) return;
    const pct = Math.max(0, (daily.timeLeft / daily.limit) * 100);
    f.style.width = pct + '%';
    f.classList.toggle('low', pct < 30);
    c.textContent = fmtClock(daily.timeLeft);
    c.classList.toggle('low', pct < 30);
  }

  function advanceDaily(ok: boolean): void {
    daily.qStartTs = Date.now();
    if (daily.idx >= daily.total - 1) window.setTimeout(finishDaily, ok ? 650 : 1500);
    else
      window.setTimeout(
        () => {
          daily.idx++;
          dealDailyPuzzle();
        },
        ok ? 800 : 1700,
      );
  }

  async function submitDailyAnswer(q: number, f: string): Promise<DailyAnswerResp | null> {
    try {
      const res = await fetch('/api/daily24/answer', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ d: daily.dateKey, q, formula: f }),
      });
      if (!res.ok) return null;
      return (await res.json()) as DailyAnswerResp;
    } catch {
      return null;
    }
  }

  async function dailySolve(): Promise<void> {
    if (daily._iv) {
      window.clearInterval(daily._iv);
      daily._iv = null;
    }
    if (!daily.active) return;
    const q = daily.idx;
    const formula = deps.getFormula();
    const localT = Math.max(0, daily.limit - daily.timeLeft);
    daily.times[q] = localT;
    daily.submits[q] = { solved: true, solution: formula, time: localT };
    daily.solved++;
    $('formula')!.classList.add('success');
    const resultEl = $('result')!;
    resultEl.className = 'result ok';

    let elapsed = localT;
    if (daily.canSubmit) {
      const r = await submitDailyAnswer(q, normalize24(formula));
      if (r && typeof r.elapsed === 'number') {
        elapsed = r.elapsed;
        daily.times[q] = r.elapsed;
        const prev = daily.submits[q];
        if (prev) prev.time = r.elapsed;
      }
      if (r && r.timeout) {
        daily.times[q] = null;
        daily.solved = Math.max(0, daily.solved - 1);
        daily.submits[q] = { solved: false, solution: null, time: daily.limit };
        resultEl.className = 'result bad';
        resultEl.textContent = i18nT('mg.g24_server_timeout');
        advanceDaily(false);
        return;
      }
    }
    resultEl.textContent = i18nT('mg.g24_solved_in', { seconds: elapsed.toFixed(1) });
    deps.bumpCombo();
    advanceDaily(true);
  }

  function toastAnswerFor(numbers: number[]): void {
    const ans = solve(numbers.map((n) => ({ value: n, expr: String(n) })));
    if (ans) {
      let p = ans[1];
      if (p.startsWith('(') && p.endsWith(')')) p = p.slice(1, -1);
      toast(i18nT('mg.g24_answer', { formula: p.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−') }));
    }
  }

  async function dailyTimeUp(): Promise<void> {
    if (daily._iv) {
      window.clearInterval(daily._iv);
      daily._iv = null;
    }
    if (!daily.active) return;
    const q = daily.idx;
    daily.times[q] = null;
    daily.submits[q] = { solved: false, solution: null, time: daily.limit };
    const resultEl = $('result')!;
    resultEl.className = 'result bad';
    resultEl.textContent = i18nT('mg.gs_timeup_unsolved');
    toastAnswerFor(deps.getNumbers());
    if (daily.canSubmit) await submitDailyAnswer(q, '');
    advanceDaily(false);
  }

  function finishDaily(): void {
    daily.active = false;
    if (daily._iv) {
      window.clearInterval(daily._iv);
      daily._iv = null;
    }
    $('diffPick')!.style.display = '';
    $('hintBtn')!.style.display = '';
    $('answerBtn')!.style.display = '';
    $('newBtn')!.classList.remove('hidden');
    $('modeBanner')!.innerHTML = '';

    const totalTime = daily.times.reduce<number>((a, t) => a + (t == null ? daily.limit : t), 0);
    const solvedTimes = daily.times.filter((x): x is number => x != null);
    const avg = solvedTimes.length ? solvedTimes.reduce<number>((a, b) => a + b, 0) / solvedTimes.length : 0;
    const best = solvedTimes.length ? Math.min(...solvedTimes) : 0;
    const success = daily.solved === daily.total;

    try {
      localStorage.setItem(
        'twentyfour_daily_last',
        JSON.stringify({ dateKey: daily.dateKey, solved: daily.solved, total: daily.total, totalTime }),
      );
    } catch {
      /* localStorage 不可用时忽略 */
    }

    if (!dailyCompletedToday()) {
      dailyComplete();
      markDailyDone('24-game');
      markGamePlayed('24-game', 'daily');
      deps.bumpCombo();
      toast(i18nT('mg.g24_daily_streak', { n: deps.getCombo() }));
    }
    openShareOverlay(
      {
        daily: true,
        key: daily.key,
        session: daily.session,
        solved: daily.solved,
        total: daily.total,
        totalTime,
        avg,
        best,
        success,
      },
      deps.getCombo(),
    );
    deps.setMode('practice');
  }

  async function loadDailyBoard(): Promise<void> {
    const el = $('dailyBoard');
    if (!el) return;
    if (!daily.canSubmit) {
      el.innerHTML = `<div class="race-empty">🌐 ${i18nT('mg.gs_offline_board')}</div>`;
      return;
    }
    try {
      const res = await fetch(`/api/daily24/leaderboard?d=${daily.dateKey}`, { credentials: 'include' });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const top: DailyRankRow[] = Array.isArray(data.top) ? data.top : [];
      if (!top.length) {
        el.innerHTML = `<div class="race-empty">${i18nT('mg.g24_daily_empty')}</div>`;
        return;
      }
      el.innerHTML = dailyBoardRowsHtml(top, (data.me as DailyRankRow | null) ?? null, deps.getProfileAvatar(), DAILY_N);
    } catch {
      el.innerHTML = `<div class="race-empty">🌐 ${i18nT('mg.g24_board_failed')}</div>`;
    }
  }

  function renderTimedBanner(): void {
    $('modeBanner')!.innerHTML = timedBannerHtml(timed);
  }

  function updateTimedClock(): void {
    const f = $('dbTimerFill');
    const c = $('dbClock');
    if (!f || !c) return;
    const pct = Math.max(0, (timed.timeLeft / timed.limit) * 100);
    f.style.width = pct + '%';
    f.classList.toggle('low', pct < 30);
    c.textContent = fmtClock(timed.timeLeft);
    c.classList.toggle('low', pct < 30);
  }

  function stopTimedTimer(): void {
    if (timed._iv) {
      window.clearInterval(timed._iv);
      timed._iv = null;
    }
  }

  function stopTimed(): void {
    timed.active = false;
    stopTimedTimer();
  }

  function startTimedTimer(): void {
    if (timed._iv) window.clearInterval(timed._iv);
    timed.timeLeft = timed.limit;
    updateTimedClock();
    timed._iv = window.setInterval(() => {
      if (!timed.active) return;
      timed.timeLeft--;
      updateTimedClock();
      if (timed.timeLeft <= 0) {
        if (timed._iv) window.clearInterval(timed._iv);
        timed._iv = null;
        timedTimeUp();
      }
    }, 1000);
  }

  function startTimed(): void {
    timed.active = true;
    timed.timeLeft = timed.limit;
    timed.solved = 0;
    timed.best = 0;

    $('diffPick')!.style.display = '';
    $('hintBtn')!.style.display = '';
    $('answerBtn')!.style.display = 'none';
    $('newBtn')!.classList.remove('hidden');
    $('enterBtn')!.classList.add('hidden');

    renderTimedBanner();
    deps.deal();
    startTimedTimer();
    deps.renderSide();
  }

  function timedSolve(): void {
    const t = Math.max(0, timed.limit - timed.timeLeft);
    stopTimedTimer();
    timed.solved++;
    if (!timed.best || t < timed.best) timed.best = t;
    const resultEl = $('result')!;
    resultEl.className = 'result ok';
    resultEl.textContent = i18nT('mg.g24_solved_in_best', {
      seconds: t.toFixed(1),
      best: timed.best.toFixed(1),
    });
    deps.renderSide();
    window.setTimeout(() => {
      if (!timed.active) return;
      renderTimedBanner();
      deps.deal();
      startTimedTimer();
    }, 1500);
  }

  function timedTimeUp(): void {
    const resultEl = $('result')!;
    resultEl.className = 'result bad';
    resultEl.textContent = i18nT('mg.gs_timeup_reveal');
    deps.skipScore();
    deps.renderSide();
    toastAnswerFor(deps.getNumbers());
    window.setTimeout(() => {
      if (!timed.active) return;
      renderTimedBanner();
      deps.deal();
      startTimedTimer();
    }, 1700);
  }

  function rerenderI18n(): void {
    if (daily.active) {
      if (daily.started) renderDailyBanner();
      else renderDailyPreStart();
    }
  }

  return {
    daily,
    timed,
    startDaily,
    stopDaily,
    startTimed,
    stopTimed,
    renderDailyPreStart,
    renderDailyBanner,
    dailySolve,
    dailyTimeUp,
    timedSolve,
    timedTimeUp,
    loadDailyBoard,
    rerenderI18n,
  };
}

export type SoloLoop = ReturnType<typeof createSoloLoop>;
