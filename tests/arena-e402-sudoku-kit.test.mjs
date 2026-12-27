import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const KIT_DIR = path.join(ROOT, 'src/games/_shared/sudoku-kit');

const timerMod = await import('../src/games/_shared/sudoku-kit/timer.ts');
const controlsMod = await import('../src/games/_shared/sudoku-kit/controls.ts');
const dialogMod = await import('../src/games/_shared/sudoku-kit/result-dialog.ts');

const ENGINES = {
  9: await import('../src/games/sudoku/engine.ts'),
  6: await import('../src/games/sudoku-6x6/engine.ts'),
  4: await import('../src/games/sudoku-4x4/engine.ts'),
};

function makeEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) || []).filter((f) => f !== fn));
    },
    dispatch(type, ev = {}) {
      for (const fn of listeners.get(type) || []) fn(ev);
    },
  };
}

function makeEl(id) {
  const classes = new Set();
  const target = makeEventTarget();
  return {
    id,
    innerHTML: '',
    textContent: '',
    dataset: {},
    disabled: false,
    onclick: null,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, on) => {
        const next = on === undefined ? !classes.has(c) : on;
        if (next) classes.add(c); else classes.delete(c);
      },
    },
    addEventListener: target.addEventListener,
    removeEventListener: target.removeEventListener,
    dispatch: target.dispatch,
  };
}

function setupDom() {
  const ids = ['stMain', 'tmSolved', 'tmStreak', 'modal', 'overlay', 'result', 'mAgain', 'mLobby', 'pad', 'newBtn', 'autoBtn', 'hintBtn'];
  const els = new Map(ids.map((id) => [id, makeEl(id)]));
  const store = new Map();
  let nextTimerId = 100;
  const intervals = new Map();
  const timeouts = new Map();
  const fakeWindow = {
    i18n: { t: (k, v) => (v ? `${k}|${JSON.stringify(v)}` : k) },
    setInterval(fn, ms) { const id = nextTimerId++; intervals.set(id, { fn, ms }); return id; },
    clearInterval(id) { intervals.delete(id); },
    setTimeout(fn, ms) { const id = nextTimerId++; timeouts.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timeouts.delete(id); },
  };
  globalThis.window = fakeWindow;
  globalThis.document = { getElementById: (id) => els.get(id) || null };
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  return {
    els, store, intervals, timeouts, fakeWindow,
    runIntervals() { for (const { fn } of [...intervals.values()]) fn(); },
    runTimeouts() { const fns = [...timeouts.values()].map((t) => t.fn); timeouts.clear(); for (const fn of fns) fn(); },
  };
}

const nonImportLines = (src) => src
  .replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?[ \t]*$/gm, '')
  .replace(/^import\s*['"][^'"]+['"];?[ \t]*$/gm, '')
  .split('\n')
  .filter((l) => l.trim() !== '').length;

const PRESETS = [
  {
    label: '9×9', size: 9, maxNumber: 9, soloClockStyle: 'mmss', boxReasonKey: 'mg.sd_reason_box3',
    unreliablePolicy: 'keep-or-random', prefix: 's9', recordBestOnDaily: false, game: 'sudoku',
    bestKeyFor: (_mode, diff) => diff || 'standard', baseNonImportLines: 829,
    engine: ENGINES[9], dir: 'sudoku',
  },
  {
    label: '6×6', size: 6, maxNumber: 6, soloClockStyle: 'tenths', boxReasonKey: 'mg.sd_reason_box2',
    unreliablePolicy: 'keep-or-random', prefix: 's6', recordBestOnDaily: false, game: 'sudoku-6x6',
    bestKeyFor: (_mode, diff) => diff || 'standard', baseNonImportLines: 843,
    engine: ENGINES[6], dir: 'sudoku-6x6',
  },
  {
    label: '4×4', size: 4, maxNumber: 4, soloClockStyle: 'mmss', boxReasonKey: 'mg.sd_reason_box2',
    unreliablePolicy: 'skip-unreliable', prefix: 's4', recordBestOnDaily: true, game: 'sudoku-4x4',
    bestKeyFor: (mode) => mode, baseNonImportLines: 758,
    engine: ENGINES[4], dir: 'sudoku-4x4',
  },
];

test('E4-02 静态契约：sudoku-kit 三模块存在、三盘入口均引用且非 import 行数各减少 ≥150', () => {
  for (const mod of ['timer.ts', 'controls.ts', 'result-dialog.ts']) {
    assert.ok(fs.existsSync(path.join(KIT_DIR, mod)), `缺少共享模块 ${mod}`);
  }
  for (const p of PRESETS) {
    const src = fs.readFileSync(path.join(ROOT, 'src/games', p.dir, 'index.ts'), 'utf8');
    for (const mod of ['timer', 'controls', 'result-dialog']) {
      assert.ok(src.includes(`sudoku-kit/${mod}`), `${p.dir} 未引用 sudoku-kit/${mod}`);
    }
    const drop = p.baseNonImportLines - nonImportLines(src);
    assert.ok(drop >= 150, `${p.dir} 非 import 行减少 ${drop} < 150`);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts['test:behavior'].includes('tests/arena-e402-sudoku-kit.test.mjs'), '本测试须注册在 behavior 层');
});

for (const p of PRESETS) {
  test(`E4-02 [${p.label}] 计时：solo 时钟格式、限时倒计时 HUD、超时回调、暂停/重置/窗口边界`, () => {
    const dom = setupDom();
    const realNow = Date.now;
    let now = 1_000_000;
    Date.now = () => now;
    try {
      let timeoutsFired = 0;
      const st = {
        running: false, startTs: now, elapsed: 0, timer: null,
        timedStartTs: now, timedSolved: 2, timedDealt: 3, timedStreak: 2, mode: 'solo',
      };
      const timer = timerMod.createSudokuTimer({
        state: st, timedLimitSec: 45, soloClockStyle: p.soloClockStyle, onTimeout: () => { timeoutsFired++; },
      });
      st.startTs = now - 65_000;
      timer.resetClock(true);
      timer.begin();
      assert.equal(st.running, true);
      assert.equal(dom.intervals.size, 1, 'begin 只保留一个 interval');
      const main = dom.els.get('stMain');
      if (p.soloClockStyle === 'mmss') assert.equal(main.innerHTML, '⏱ <b>1:05</b>');
      else assert.equal(main.innerHTML, '⏱ <b>65.0s</b>');

      st.mode = 'timed';
      timer.startTimedWindow();
      assert.equal(st.timedDealt, 1);
      now += 10_000;
      timer.tick();
      assert.ok(main.innerHTML.includes('<b>35.0s</b> · ✅ 2'));
      assert.equal(dom.els.get('tmSolved').textContent, '2');
      assert.equal(dom.els.get('tmStreak').textContent, '2');
      assert.equal(timer.withinTimedLimit(), true);
      now += 35_000;
      timer.tick();
      assert.equal(timeoutsFired, 1, '45s 到时触发超时回调');
      timer.stop();
      assert.equal(st.running, false);
      assert.equal(st.timer, null);
      assert.equal(dom.intervals.size, 0, 'stop 清理 interval');
    } finally {
      Date.now = realNow;
    }
  });

  test(`E4-02 [${p.label}] 自动候选：只填可填空格铅笔标记、记录撤销、toast 计数与去重边界`, () => {
    setupDom();
    const n = p.size * p.size;
    const solved = p.engine.generateSolved(p.engine.mulberry32(1234));
    const given = new Array(n).fill(0);
    const grid = solved.slice();
    const empties = [];
    for (let i = 0; i < n; i += 5) {
      given[i] = 1; // 模拟线索格
      empties.push(i);
    }
    // 留两个真正可填空格
    grid[1] = 0;
    grid[n - 1] = 0;
    const toFill = [1, n - 1];
    const undoStack = [];
    const marks = Array.from({ length: n }, () => new Set());
    let renders = 0;
    const notices = [];
    const auto = controlsMod.createSudokuAutoAction({
      isRunning: () => true,
      getGiven: () => given.map((g, i) => (toFill.includes(i) ? 0 : (grid[i] || g ? 1 : 0))),
      grid: () => grid,
      candidatesFor: (i) => p.engine.candidates(grid, i),
      pushUndo: (i) => undoStack.push(i),
      setMarks: (i, m) => { marks[i] = m; },
      onRender: () => { renders++; },
      notify: (msg) => notices.push(msg),
    });
    auto();
    assert.equal(renders, 1);
    assert.deepEqual(undoStack, toFill);
    for (const i of toFill) assert.ok(marks[i].size >= 1, '空格填入候选');
    assert.ok(notices[0].startsWith('mg.sd_toast_candidates'), notices[0]);

    // 全部填满后再点 → 提示 committed 分支
    for (const i of toFill) grid[i] = solved[i];
    auto();
    assert.ok(notices[1].startsWith('mg.sd_toast_committed'), notices[1]);
  });

  test(`E4-02 [${p.label}] 提示：naked single 只提示不落子、宫原因键差异、污染盘面诚实策略差异`, () => {
    setupDom();
    const n = p.size * p.size;
    const solved = p.engine.generateSolved(p.engine.mulberry32(77));
    const rules = {
      maxNumber: p.maxNumber, boxReasonKey: p.boxReasonKey, unreliablePolicy: p.unreliablePolicy,
      rowOf: p.engine.rowOf, colOf: p.engine.colOf, boxOf: p.engine.boxOf,
    };

    // 1) 只剩一个空格 → naked single
    const grid1 = solved.slice();
    grid1[0] = 0;
    const given1 = grid1.map((v) => (v ? 1 : 0));
    const single = controlsMod.computeSudokuHint({ running: true, grid: grid1, given: given1, solution: solved }, rules);
    assert.deepEqual(single, { best: 0, cands: [solved[0]] });

    let sel = -1, renders = 0, flashes = 0;
    const notices = [];
    const hintAction = controlsMod.createSudokuHintAction({
      ...rules,
      getBoard: () => ({ running: true, grid: grid1, given: given1, solution: solved }),
      onSelect: (i) => { sel = i; },
      onRender: () => { renders++; },
      flashHint: () => { flashes++; },
      notify: (m) => notices.push(m),
    });
    hintAction();
    assert.equal(sel, 0);
    assert.equal(renders, 1);
    assert.equal(grid1[0], 0, '提示绝不直接代打落子');
    assert.ok(notices[0].startsWith('mg.sd_hint_must_be'), notices[0]);
    assert.equal(flashes, 1, '显式注入的 flashHint 回调被调用一次');
  });

  test(`E4-02 [${p.label}] 提示细节：flashHint 注入计数、box 原因键、skip-unreliable 与 keep-or-random 分支`, () => {
    setupDom();
    const solved = p.engine.generateSolved(p.engine.mulberry32(99));
    const rules = {
      maxNumber: p.maxNumber, boxReasonKey: p.boxReasonKey, unreliablePolicy: p.unreliablePolicy,
      rowOf: p.engine.rowOf, colOf: p.engine.colOf, boxOf: p.engine.boxOf,
    };
    const grid = solved.slice();
    grid[0] = 0;
    const given = grid.map((v) => (v ? 1 : 0));
    const notices = [];
    const run = controlsMod.createSudokuHintAction({
      ...rules,
      getBoard: () => ({ running: true, grid, given, solution: solved }),
      onSelect: () => {},
      onRender: () => {},
      notify: (m) => notices.push(m),
    });
    run();
    assert.equal(notices.length, 1);

    // 构造 box 内唯一缺席、但行/列各另有一个空格（使行/列检查不成立 → 命中 box 原因键）
    const S = solved;
    const i = 0;
    let sameRowOtherBox = -1, sameColOtherBox = -1;
    for (let j = 1; j < S.length; j++) {
      if (sameRowOtherBox < 0 && p.engine.rowOf(j) === p.engine.rowOf(i) && p.engine.boxOf(j) !== p.engine.boxOf(i)) sameRowOtherBox = j;
      if (sameColOtherBox < 0 && p.engine.colOf(j) === p.engine.colOf(i) && p.engine.boxOf(j) !== p.engine.boxOf(i)) sameColOtherBox = j;
    }
    const g2 = S.slice();
    g2[i] = 0; g2[sameRowOtherBox] = 0; g2[sameColOtherBox] = 0;
    const reason = controlsMod.nakedSudokuReason(g2, i, S[i], rules);
    assert.equal(reason, p.boxReasonKey, `应命中配置的宫原因键 ${p.boxReasonKey}`);

    // 污染诚实性：唯一空格 p 的候选值与传入 solution 不符且无 honest 格
    const gridPolluted = S.slice();
    gridPolluted[0] = 0;
    const badSolution = S.slice();
    badSolution[0] = (S[0] % p.maxNumber) + 1; // 不同于 S[0] 的数字
    const boardPolluted = { running: true, grid: gridPolluted, given: gridPolluted.map((v) => (v ? 1 : 0)), solution: badSolution };
    const strictHit = controlsMod.computeSudokuHint(boardPolluted, { ...rules, unreliablePolicy: 'skip-unreliable' });
    const legacyHit = controlsMod.computeSudokuHint(boardPolluted, { ...rules, unreliablePolicy: 'keep-or-random' });
    if (p.unreliablePolicy === 'skip-unreliable') assert.equal(strictHit, null, '4×4 策略宁可不给提示也不给可疑数字');
    else assert.ok(legacyHit !== null, '9×9/6×6 原兜底保留 best');
  });

  test(`E4-02 [${p.label}] 结算弹层：solo/daily 最佳成绩与每日去重、错误耗尽、限时续盘/超时与重开回调`, () => {
    const dom = setupDom();
    const snap = { mode: 'solo', diff: 'hard', elapsed: 12.34, running: true };
    const ts = { timedSolved: 0, timedStreak: 0, timedDealt: 2 };
    let retry = 0, retryTimed = 0, lobby = 0, nextDeal = 0, recorded = 0, canCont = true;
    const dlg = dialogMod.createSudokuResultDialog({
      classPrefix: p.prefix,
      bestStorageKey: `${p.prefix}_best_test`,
      dailyStorageKey: `${p.prefix}_daily_test`,
      maxMistakes: 3,
      recordBestOnDaily: p.recordBestOnDaily,
      bestKeyFor: p.bestKeyFor,
      shanghaiDateKey: () => '2026-12-27',
      onRecordDaily: (sec) => { recorded++; assert.ok(sec > 0); },
      timedState: ts,
      getSnapshot: () => ({ ...snap, running: snap.running }),
      onStopTimer: () => { snap.running = false; },
      canContinueTimed: () => canCont,
      onNextTimedDeal: () => { nextDeal++; },
      onRetryFromModal: () => { retry++; },
      onRetryTimedFromModal: () => { retryTimed++; },
      onGoLobby: () => { lobby++; },
    });
    const unbindOverlay = dlg.bindOverlayDismiss();

    // solo win
    dlg.winSoloDaily();
    const ov = dom.els.get('overlay');
    assert.equal(dlg.isOpen(), true);
    const modalHtml = dom.els.get('modal').innerHTML;
    assert.ok(modalHtml.includes(`class="${p.prefix}-verdict"`));
    assert.ok(modalHtml.includes(`class="${p.prefix}-scores"`));
    assert.ok(dom.els.get('result').innerHTML.includes('mg.sd_solved_in_html'));
    const expectedSoloKey = p.bestKeyFor('solo', 'hard');
    assert.equal(JSON.parse(globalThis.localStorage.getItem(`${p.prefix}_best_test`) || '{}')[expectedSoloKey], 12.3);

    dom.els.get('mAgain').onclick();
    assert.equal(retry, 1);
    assert.equal(dlg.isOpen(), false);

    // daily win：同日第二次不重复 recordDaily
    snap.mode = 'daily';
    dlg.winSoloDaily();
    assert.equal(recorded, 1);
    assert.ok(dom.els.get('modal').innerHTML.includes('mg.sd_daily_logged'));
    dlg.winSoloDaily();
    assert.equal(recorded, 1);
    assert.ok(dom.els.get('modal').innerHTML.includes('mg.sd_daily_already'));
    const bestStored = JSON.parse(globalThis.localStorage.getItem(`${p.prefix}_best_test`) || '{}');
    if (p.recordBestOnDaily) assert.ok(bestStored.daily > 0);
    else assert.equal(bestStored.daily, undefined);

    // endMistakes 非 running 不弹，running 时停表并弹失败结算
    dlg.hide();
    snap.running = false;
    dlg.endMistakes();
    assert.equal(dlg.isOpen(), false);
    snap.running = true;
    dlg.endMistakes();
    assert.equal(snap.running, false);
    assert.ok(dom.els.get('modal').innerHTML.includes('mg.sd_verdict_out_of_lives'));
    dom.els.get('mLobby').onclick();
    assert.equal(lobby, 1);

    // timed win → 1500ms 续盘窗口；endTimed → unsolved = dealt - solved
    snap.mode = 'timed';
    snap.running = true;
    dlg.winTimed();
    assert.equal(ts.timedSolved, 1);
    assert.equal(ts.timedStreak, 1);
    assert.ok(dom.els.get('result').innerHTML.includes('mg.sd_timed_next_incoming_html'));
    dom.runTimeouts();
    assert.equal(nextDeal, 1);
    assert.ok(dom.els.get('result').innerHTML.includes('mg.sd_timed_next_streak'));
    canCont = false;
    dlg.winTimed();
    dom.runTimeouts();
    assert.equal(nextDeal, 1, '窗口已关闭时不续盘');

    dlg.endTimed();
    const endHtml = dom.els.get('modal').innerHTML;
    assert.ok(endHtml.includes('mg.sd_verdict_timeup'));
    assert.ok(endHtml.includes(`>${Math.max(0, ts.timedDealt - ts.timedSolved)}<small>`));
    dom.els.get('mAgain').onclick();
    assert.equal(retryTimed, 1);

    // overlay 背景点击关闭；点弹层内部不关闭
    dlg.show('<div>body</div>', () => {});
    ov.dispatch('click', { target: dom.els.get('modal') });
    assert.equal(dlg.isOpen(), true);
    ov.dispatch('click', { target: ov });
    assert.equal(dlg.isOpen(), false);
    unbindOverlay();
  });

  test(`E4-02 [${p.label}] 键盘/工具按钮/数字键盘绑定：数字上限、环绕移动、Escape 先关弹层`, () => {
    const dom = setupDom();
    const target = makeEventTarget();
    let placed = [], erased = 0, notes = 0, rendered = 0, exitLobby = 0, sel = 0;
    const dlgRef = dialogMod.createSudokuResultDialog({
      classPrefix: p.prefix, bestStorageKey: 'k', dailyStorageKey: 'd', maxMistakes: 3,
      recordBestOnDaily: false, bestKeyFor: () => 'k', shanghaiDateKey: () => 'd',
      onRecordDaily: () => {}, timedState: { timedSolved: 0, timedStreak: 0, timedDealt: 0 },
      getSnapshot: () => ({ mode: 'solo', elapsed: 0, running: true }), onStopTimer: () => {},
      canContinueTimed: () => false, onNextTimedDeal: () => {}, onRetryFromModal: () => {},
      onRetryTimedFromModal: () => {}, onGoLobby: () => {},
    });
    const off = controlsMod.bindSudokuKeyboard({
      maxNumber: p.maxNumber, size: p.size,
      getView: () => 'play', getSel: () => sel, setSel: (i) => { sel = i; },
      rowOf: p.engine.rowOf, colOf: p.engine.colOf,
      onPlace: (v) => placed.push(v), onErase: () => erased++, onToggleNotes: () => notes++, onRender: () => rendered++,
      isModalOpen: () => dlgRef.isOpen(), onCloseModal: () => dlgRef.hide(), onExitLobby: () => exitLobby++,
      target,
    });

    target.dispatch('keydown', { key: String(p.maxNumber), preventDefault() {} });
    assert.deepEqual(placed, [p.maxNumber]);
    for (const badKey of ['0', 'q', ...(p.maxNumber < 9 ? [String(p.maxNumber + 1)] : [])]) {
      target.dispatch('keydown', { key: badKey, preventDefault() {} });
    }
    assert.deepEqual(placed, [p.maxNumber], '0 / 非数字 / 超尺寸数字键不触发落子');
    let prevented = false;
    sel = 0;
    target.dispatch('keydown', { key: 'ArrowLeft', preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(sel, p.size - 1, '行内左环绕');
    target.dispatch('keydown', { key: 'n', preventDefault() {} });
    target.dispatch('keydown', { key: 'Backspace', preventDefault() {} });
    assert.equal(notes, 1);
    assert.equal(erased, 1);
    assert.ok(rendered >= 1);

    dlgRef.show('<div>x</div>', () => {});
    target.dispatch('keydown', { key: 'Escape', preventDefault() {} });
    assert.equal(dlgRef.isOpen(), false);
    assert.equal(exitLobby, 0, 'Esc 先关弹层不离开牌桌');
    target.dispatch('keydown', { key: 'Escape', preventDefault() {} });
    assert.equal(exitLobby, 1);
    off();

    let newCount = 0, autoCount = 0, hintCount = 0;
    const offTools = controlsMod.bindSudokuToolButtons({ onNew: () => newCount++, onAuto: () => autoCount++, onHint: () => hintCount++ });
    dom.els.get('newBtn').dispatch('click');
    dom.els.get('autoBtn').dispatch('click');
    dom.els.get('hintBtn').dispatch('click');
    assert.deepEqual([newCount, autoCount, hintCount], [1, 1, 1]);
    offTools();

    const acts = [];
    const offPad = controlsMod.bindSudokuPadControls({
      padId: 'pad', onUndo: () => acts.push('undo'), onErase: () => acts.push('erase'),
      onToggleNotes: () => acts.push('notes'), onPlace: (v) => acts.push(v),
    });
    const clickPad = (btn) => dom.els.get('pad').dispatch('click', { target: { closest: () => btn } });
    clickPad({ dataset: { act: 'undo' } });
    clickPad({ dataset: { act: 'erase' } });
    clickPad({ dataset: { act: 'notes' } });
    clickPad({ dataset: { v: '3' } });
    assert.deepEqual(acts, ['undo', 'erase', 'notes', 3]);
    offPad();
  });
}
