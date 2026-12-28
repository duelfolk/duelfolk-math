// E8-04 数独独立盘前端 behavior 测试：真实 import 并执行 sudoku adapter 与 MpShell。
// 覆盖：本地点击立即画格与擦除 0 草稿、行/列/宫冲突（含 6x6 2×3 宫精确形状）、填满无冲突自动 sudoku_submit、
// sudoku_submit_reject 不弹大结算层不清盘、对手 sudoku_placed 不污染、draftGrid 恢复与题面保护、
// round_resume 全链路恢复、sudoku_game_over/sudoku_timeout 比分同步、practice 与 SV relay 旧行为不变。
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./_ts-resolve-hook.mjs', import.meta.url);

const killerStubHook = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier.includes('killer-sudoku/engine')) return { url: 'stub:killer-sudoku-engine', shortCircuit: true };
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  if (url === 'stub:killer-sudoku-engine') return { format: 'module', shortCircuit: true, source: 'export function generateKiller() { throw new Error("not used in E8-04 tests"); }' };
  return nextLoad(url, context);
}
`;
register('data:text/javascript,' + encodeURIComponent(killerStubHook), import.meta.url);

const LABELS = {
  'mg.mp_sudoku_indep_conflict': 'CONFLICT_LABEL',
  'mg.mp_sudoku_indep_checking': 'CHECKING_LABEL',
  'mg.mp_sudoku_indep_reject': 'REJECT_LABEL',
  'mg.mp_sudoku_board_timeout': 'TIMEOUT_LABEL_{round}/{max}',
  'mg.mp_sudoku_board_done': 'DONE_LABEL_{round}/{max}',
  'mg.mp_sudoku_board_wrong': '{n}_WRONG',
  'mg.mp_sudoku_all_done': 'ALL_DONE_LABEL',
  'mg.mp_sudoku_tap_hint': 'TAP_HINT',
  'mg.mp_sudoku_grid_rule': 'GRID_RULE',
  'mg.mp_sudoku_relay_rule': 'RELAY_RULE',
  'mg.mp_sudoku_waiting_host': 'WAITING_LABEL',
  'mg.shared_keep_playing': 'KEEP_PLAYING_LABEL',
  'mg.mp_you_won_short': 'YOU_WON_LABEL',
  'player.opp': 'OPP_LABEL',
  'status.draw': 'DRAW_LABEL',
};

globalThis.location = { host: 'numeriduel.com', protocol: 'https:', search: '' };
globalThis.window = {
  location: globalThis.location,
  i18n: {
    t(key, vars) {
      const raw = LABELS[key] || key;
      return String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
    },
  },
  addEventListener() {},
  removeEventListener() {},
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
};
globalThis.localStorage = { getItem: (k) => (k === 'mp_name' ? 'Me' : null), setItem() {}, removeItem() {} };

class FakeEl {
  constructor(tag = 'div') {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.style = {};
    this.attrs = {};
    this.listeners = {};
    this.textContent = '';
    this._innerHTML = '';
    this.id = '';
    this.className = '';
    const cls = new Set();
    this.classList = {
      add: (...cs) => cs.forEach((c) => cls.add(c)),
      remove: (...cs) => cs.forEach((c) => cls.delete(c)),
      contains: (c) => cls.has(c),
      toggle: (c, force) => { const on = force === undefined ? !cls.has(c) : !!force; if (on) cls.add(c); else cls.delete(c); return on; },
    };
  }
  set innerHTML(v) { this._innerHTML = String(v); if (v === '') this.children = []; }
  get innerHTML() { return this._innerHTML; }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'id') this.id = String(v);
  }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { c.parentElement = this; this.children.push(c); return c; }
  insertBefore(c, ref) {
    const i = this.children.indexOf(ref);
    c.parentElement = this;
    if (i >= 0) this.children.splice(i, 0, c); else this.children.push(c);
    return c;
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener() {}
  click() { for (const fn of this.listeners.click || []) fn({ type: 'click', target: this }); }
  matches(sel) {
    if (sel.startsWith('#')) return this.id === sel.slice(1) || this.attrs.id === sel.slice(1);
    if (sel.startsWith('.')) return String(this.className || '').split(/\s+/).includes(sel.slice(1));
    return this.tagName === sel.toUpperCase();
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (node) => {
      for (const c of node.children) {
        if (c.matches(sel)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

globalThis.document = {
  documentElement: { lang: 'en' },
  head: new FakeEl('head'),
  createElement: (tag) => new FakeEl(tag),
  createElementNS: (_ns, tag) => new FakeEl(tag),
  addEventListener() {},
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
};

const { MpShell } = await import('../src/games/_shared/mp-client.ts');
const { createSudokuAdapter, findSudokuConflicts } = await import('../src/games/_shared/mp-adapters/sudoku.ts');

// 合法 4×4 解（每行/列/2×2 宫均为 1..4）
const S4 = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
const P4 = S4.map((v, i) => (i === 0 || i === 5 || i === 10 || i === 15 ? v : 0));

function makeHarness({ size = 4, gameType = 'sudoku-4x4', relay = false } = {}) {
  const adapter = createSudokuAdapter({ gameType, label: gameType, size });
  const tableWrap = new FakeEl('div');
  const boardEl = new FakeEl('div');
  tableWrap.appendChild(boardEl);
  const sent = [];
  let relaySubmits = 0;
  const shell = {
    relay,
    round: 1,
    maxRounds: 3,
    room: null,
    boardEl,
    modalEl: new FakeEl('div'),
    sendAction: (a) => sent.push(a),
    relaySubmit: () => { relaySubmits += 1; },
  };
  return {
    adapter, tableWrap, boardEl, shell, sent,
    cells: () => boardEl.children[0].children,
    note: () => tableWrap.querySelector('.md-practice-note'),
    relayCount: () => relaySubmits,
  };
}

function makeFullShell(adapter, cb = {}) {
  const shell = new MpShell(adapter, cb);
  const root = new FakeEl('div');
  const tableWrap = new FakeEl('div');
  const boardEl = new FakeEl('div');
  tableWrap.appendChild(boardEl);
  root.appendChild(tableWrap);
  shell.root = root;
  shell.lobbyEl = new FakeEl('div');
  shell.modalEl = new FakeEl('div');
  shell.boardEl = boardEl;
  shell.relay = false;
  shell.myName = 'Me';
  const wsSent = [];
  shell.ws = { readyState: 1, send(s) { wsSent.push(JSON.parse(String(s))); } };
  const gameOverCalls = [];
  shell.showGameOver = (d) => { gameOverCalls.push(d); };
  return { shell, root, tableWrap, boardEl, wsSent, gameOverCalls };
}

test('E8-04 findSudokuConflicts：6x6 严格按 2 行×3 列宫判重，不漏判也不误判，行列与 9x9/4x4 正确', () => {
  // 真实同宫（r0c0=0 与 r1c2=8? 用 (0,2) 与 (1,0)：idx2 与 idx6 同 2×3 宫，不同行不同列）→ 必判冲突
  const gBox = new Array(36).fill(0);
  gBox[2] = 5; gBox[6] = 5;
  assert.deepEqual([...findSudokuConflicts(gBox, 6)].sort((a, b) => a - b), [2, 6], '同 2×3 宫不同行列重复必须检出');

  // 若错用 3 行×2 宫会误判 (0,0)=idx0 与 (2,1)=idx13 同宫；真实 2×3 下它们分属不同宫带 → 不报
  const gWrong3x2 = new Array(36).fill(0);
  gWrong3x2[0] = 5; gWrong3x2[13] = 5;
  assert.equal(findSudokuConflicts(gWrong3x2, 6).size, 0, '不同 2×3 宫的格子不得误判同宫');

  // 同行重复 & 同列重复
  const gRow = new Array(36).fill(0); gRow[0] = 4; gRow[5] = 4;
  assert.deepEqual([...findSudokuConflicts(gRow, 6)].sort((a, b) => a - b), [0, 5]);
  const gCol = new Array(36).fill(0); gCol[0] = 4; gCol[12] = 4;
  assert.deepEqual([...findSudokuConflicts(gCol, 6)].sort((a, b) => a - b), [0, 12]);

  // 部分填满但无重复 → 0；4×4 与 9×9 宫形状各归其位
  assert.equal(findSudokuConflicts(S4.map((v, i) => (i < 10 ? v : 0)), 4).size, 0, '合法 4×4 前半盘无冲突');
  const g9 = new Array(81).fill(0); g9[0] = 7; g9[20] = 7; // r0c0 与 r2c2 同 3×3 宫
  assert.equal(findSudokuConflicts(g9, 9).size, 2, '9x9 3×3 宫冲突检出');
});

test('E8-04 独立盘本地点击立即画格、本人输入态着色、擦除发 value:0、题面格不可改', () => {
  const h = makeHarness();
  h.adapter.renderRound({ puzzle: P4, independent: true }, {}, h.boardEl, h.shell);
  assert.equal(h.adapter.onMessage({ type: 'sudoku_new_game', independent: true }, h.shell), false);

  const cell1 = h.cells()[1];
  cell1.click();
  assert.equal(cell1.textContent, '1', '点击后 DOM 立即显示数字，不等服务端回包');
  assert.equal(cell1.style.background, '#FEF2F2', '值 1 与行首题面 1 重复，本地即时红框提示');
  cell1.click(); // 改为 2（与行/列/宫均不冲突）
  assert.equal(cell1.textContent, '2');
  assert.equal(cell1.style.background, '#EFF6FF', '无冲突本人输入态底色');
  assert.deepEqual(h.sent[0], { type: 'sudoku_place', index: 1, value: 1 });
  assert.ok(!h.sent.some((m) => m.type === 'sudoku_submit'), '未填满不发 sudoku_submit');

  for (let k = 0; k < 3; k++) cell1.click(); // 3,4,0
  assert.equal(cell1.textContent, '', '循环到 0 擦除本地格');
  assert.deepEqual(h.sent[h.sent.length - 1], { type: 'sudoku_place', index: 1, value: 0 }, '擦除发送 value:0 草稿');

  const sentBefore = h.sent.length;
  h.cells()[0].click();
  assert.equal(h.cells()[0].textContent, String(S4[0]), '题面格点击不变');
  assert.equal(h.sent.length, sentBefore, '题面格点击不发消息');
});

test('E8-04 本地冲突红框轻提示且不阻断输入、冲突未解不发提交，解冲突填满自动发 sudoku_submit', () => {
  const h = makeHarness();
  const draft = S4.slice();
  draft[1] = 0; // 唯一空格在 idx1，初值 S4[1]=2
  h.adapter.renderRound({ puzzle: P4, independent: true, draftGrid: draft }, {}, h.boardEl, h.shell);

  // 第一次点 idx1 → 1，与题面 idx0=1 同行/宫重复 → 满盘但有冲突 → 不自动提交
  h.cells()[1].click();
  assert.equal(h.cells()[1].textContent, '1');
  assert.ok(String(h.cells()[1].style.outline).includes('2px solid'), '冲突格红框样式');
  assert.equal(h.note().textContent, 'CONFLICT_LABEL');
  assert.ok(!h.sent.some((m) => m.type === 'sudoku_submit'), '有冲突即使全满也不发 sudoku_submit');
  assert.ok(h.sent.some((m) => m.type === 'sudoku_place' && m.value === 1), '冲突也不阻断 sudoku_place 草稿同步');

  // 第二次点 idx1 → 2（正确值）→ 冲突消除且全满 → 自动发 sudoku_submit
  h.cells()[1].click();
  assert.equal(h.cells()[1].style.outline, 'none', '修改后冲突样式即时清除');
  const submits = h.sent.filter((m) => m.type === 'sudoku_submit');
  assert.equal(submits.length, 1, '填满无冲突恰好自动提交一次');
  assert.deepEqual(submits[0].grid, S4, '提交 grid 为完整正确盘面副本');
  assert.equal(h.note().textContent, 'CHECKING_LABEL');

  // 擦除一个格子（nv→0）→ 不再提交，且清掉「核对中」轻提示
  const submitBefore = h.sent.filter((m) => m.type === 'sudoku_submit').length;
  h.cells()[1].click(); h.cells()[1].click(); h.cells()[1].click(); // 3,4,0
  assert.equal(h.cells()[1].textContent, '');
  assert.equal(h.sent[h.sent.length - 1].value, 0);
  assert.equal(h.sent.filter((m) => m.type === 'sudoku_submit').length, submitBefore);
  assert.ok(String(h.note().attrs.style).includes('display:none'), '未满盘且无冲突时清理旧提示');
  h.adapter.dispose?.();
});

test('E8-04 独立盘忽略 sudoku_placed 画格污染；draftGrid 恢复强保题面格且非法草稿回退', () => {
  const h = makeHarness();
  h.adapter.renderRound({ puzzle: P4, independent: true }, {}, h.boardEl, h.shell);
  h.cells()[1].click();
  const r = h.adapter.onMessage({ type: 'sudoku_placed', player: 'Bob', index: 1, value: 4, correct: true }, h.shell);
  assert.equal(r, true, 'sudoku_placed 仍返回 true 消费');
  assert.equal(h.cells()[1].textContent, '1', '对手 sudoku_placed 不改本地 DOM');
  h.adapter.onMessage({ type: 'sudoku_placed', player: 'Me', index: 1, value: 4 }, h.shell);
  assert.equal(h.cells()[1].textContent, '1', '本人残留回包也不覆盖本地草稿');
  h.cells()[1].click();
  assert.equal(h.cells()[1].textContent, '2', '下一次点击仍从本地 grid 值循环而非回包值');

  // draftGrid 合法但题面位被篡改 → 强制 puzzle
  const draft = S4.slice();
  draft[0] = 4; draft[5] = 1; draft[1] = 3;
  h.adapter.renderRound({ puzzle: P4, independent: true, draftGrid: draft }, {}, h.boardEl, h.shell);
  assert.equal(h.cells()[0].textContent, String(S4[0]), '题面 0 不被 draftGrid 覆盖');
  assert.equal(h.cells()[5].textContent, String(S4[5]), '题面 5 不被 draftGrid 覆盖');
  assert.equal(h.cells()[1].textContent, '3', '非题面格用 draftGrid 恢复');

  // 长度错误 / 非法值回退 puzzle.slice()
  h.adapter.renderRound({ puzzle: P4, independent: true, draftGrid: [1, 2] }, {}, h.boardEl, h.shell);
  assert.equal(h.cells()[1].textContent, '', '长度不足回退空草稿');
  h.adapter.renderRound({ puzzle: P4, independent: true, draftGrid: draft.map((v, i) => (i === 2 ? 99 : v)) }, {}, h.boardEl, h.shell);
  assert.equal(h.cells()[2].textContent, '', '越界数字 draftGrid 整体判非法回退');
});

test('E8-04 旧非独立 DO 共享盘与 practice 行为不变', () => {
  // 旧帧无 independent：Bob 的 sudoku_placed 仍画到共享盘
  const h = makeHarness();
  h.adapter.renderRound({ puzzle: P4 }, {}, h.boardEl, h.shell);
  h.adapter.onMessage({ type: 'sudoku_placed', player: 'Bob', index: 2, value: 3 }, h.shell);
  assert.equal(h.cells()[2].textContent, '3', '旧非 practice 共享盘保留 sudoku_placed 画格');
  // 填满也不发 sudoku_submit（只发 sudoku_place）
  h.adapter.renderRound({ puzzle: P4 }, {}, h.boardEl, h.shell);
  for (let i = 0; i < 16; i++) {
    if (P4[i]) continue;
    for (let v = 0; v < S4[i]; v++) h.cells()[i].click();
  }
  assert.ok(!h.sent.some((m) => m.type === 'sudoku_submit'), '非独立旧盘不自动整盘提交');

  // practice 房：不发 sudoku_submit、别人落子不画、board_done 词条仍工作
  const hp = makeHarness();
  hp.adapter.renderRound({ puzzle: P4, practice: true, independent: true }, {}, hp.boardEl, hp.shell);
  assert.equal(hp.note(), null);
  hp.cells()[1].click();
  hp.adapter.onMessage({ type: 'sudoku_placed', player: 'Bob', index: 2, value: 3 }, hp.shell);
  assert.equal(hp.cells()[2].textContent, '', 'practice 别人落子不画到本人盘');
  for (let i = 0; i < 16; i++) {
    if (P4[i]) continue;
    // idx1 已点过一次（值为1），补足到目标值或继续循环
    const cur = Number(hp.cells()[i].textContent || 0);
    const clicks = (S4[i] - cur + 5) % 5;
    for (let k = 0; k < clicks; k++) hp.cells()[i].click();
  }
  assert.ok(!hp.sent.some((m) => m.type === 'sudoku_submit'), 'practice 即使传 independent 也不自动提交');
  assert.equal(hp.adapter.onMessage({ type: 'sudoku_board_done', round: 1, maxRounds: 5, timeMs: 12000, wrong: 0 }, hp.shell), true);
  assert.ok(hp.note().textContent.includes('DONE_LABEL_1/5'));
});

test('E8-04 SV relay 模式保持本地 checkWin / relaySubmit 原行为，不发 sudoku_place/submit', () => {
  const h = makeHarness({ relay: true });
  h.adapter.renderRound({ puzzle: P4, _solution: S4, independent: true }, {}, h.boardEl, h.shell);
  for (let i = 0; i < 16; i++) {
    if (P4[i]) continue;
    for (let k = 0; k < S4[i]; k++) h.cells()[i].click();
  }
  assert.equal(h.relayCount(), 1, 'relay 填满匹配 solution 恰好 relaySubmit 一次');
  assert.equal(h.sent.length, 0, 'relay 模式不发 sudoku_place / sudoku_submit');
});

test('E8-04 MpShell 全链路：round_resume 恢复草稿、reject 不弹结算、game_over/timeout 同步比分', () => {
  const playerEvents = [];
  const adapter = createSudokuAdapter({ gameType: 'sudoku-4x4', label: '4x4', size: 4 });
  const { shell, tableWrap, boardEl, wsSent, gameOverCalls } = makeFullShell(adapter, {
    onPlayersChanged: (players) => playerEvents.push(JSON.parse(JSON.stringify(players))),
  });

  shell.handleMsg({ type: 'sudoku_new_game', round: 1, maxRounds: 3, timeLimit: 120, puzzle: P4, independent: true, players: [{ name: 'Me', score: 0 }, { name: 'Bob', score: 0 }] });
  assert.equal(boardEl.children[0].children.length, 16, 'sudoku_new_game 渲染 16 格');

  const draft = S4.slice();
  draft[2] = 0; draft[7] = 0; // 留 idx2、idx7 两个空位
  shell.handleMsg({ type: 'round_resume', round: 1, maxRounds: 3, timeLimit: 95, puzzle: P4, independent: true, draftGrid: draft, players: [{ name: 'Me', score: 0 }, { name: 'Bob', score: 0 }] });
  const cells = boardEl.children[0].children;
  assert.equal(cells[3].textContent, String(S4[3]), 'round_resume 经 renderRound 恢复 draftGrid 草稿');
  assert.equal(cells[0].textContent, String(S4[0]));
  assert.equal(cells[2].textContent, '', 'draftGrid 空格保持空白');

  // 填 idx7 到 S4[7]=2（点击 2 次）→ 仍未满不发提交；再填 idx2 两次到 S4[2]=3 → 自动提交
  cells[7].click(); cells[7].click();
  assert.ok(!wsSent.some((m) => m.type === 'sudoku_submit'));
  cells[2].click(); cells[2].click(); cells[2].click();
  const submits = wsSent.filter((m) => m.type === 'sudoku_submit');
  assert.equal(submits.length, 1);
  assert.deepEqual(submits[0].grid, S4);

  // reject 两次：不弹结算层、不清盘、只保留一个提示节点
  shell.handleMsg({ type: 'sudoku_submit_reject' });
  shell.handleMsg({ type: 'sudoku_submit_reject' });
  assert.equal(gameOverCalls.length, 0, 'reject 绝不触发 showGameOver');
  assert.equal(shell.modalEl.classList.contains('show'), false, 'reject 不打开大结算弹层');
  assert.equal(tableWrap.querySelectorAll('.md-practice-note').length, 1, '重复 reject 复用同一提示节点');
  const note = tableWrap.querySelector('.md-practice-note');
  assert.equal(note.textContent, 'REJECT_LABEL');
  assert.equal(note.dataset.tone, 'error');
  assert.ok(String(note.attrs.style).includes('box-shadow'), 'reject 有醒目光晕样式');
  assert.equal(cells[3].textContent, String(S4[3]), 'reject 不清空玩家棋盘');
  cells[3].click(); // 玩家可继续修改
  assert.ok(wsSent[wsSent.length - 1].type === 'sudoku_place', 'reject 后棋盘继续可交互');

  // 先推一条对手残留 sudoku_placed 也不污染
  shell.handleMsg({ type: 'sudoku_placed', player: 'Bob', index: 1, value: 9 });
  assert.equal(cells[1].textContent, String(draft[1]));

  // 轮末 sudoku_game_over：消费 + 同步外壳 players 与 onPlayersChanged + 不弹大结算 + 不写 solution 入盘
  shell.handleMsg({ type: 'sudoku_game_over', winner: 0, winnerName: 'Me', players: [{ name: 'Me', score: 2, avatar: 'av' }, { name: 'Bob', score: 1 }], solution: [9, 9, 9] });
  assert.equal(gameOverCalls.length, 0);
  assert.equal(shell.modalEl.classList.contains('show'), false);
  assert.equal(shell.players.Me.score, 2);
  assert.equal(shell.players.Bob.score, 1);
  assert.equal(shell.players.Me.avatar, 'av');
  assert.ok(playerEvents.length > 0 && playerEvents[playerEvents.length - 1].Me.score === 2, 'onPlayersChanged 收到最新分数');
  assert.ok(note.textContent.includes('YOU_WON_LABEL') && note.textContent.includes('KEEP_PLAYING_LABEL'));

  // sudoku_timeout 同样同步 players 分数与 timeout 提示
  shell.handleMsg({ type: 'sudoku_timeout', round: 1, maxRounds: 3, players: [{ name: 'Me', score: 5 }, { name: 'Bob', score: 4 }], solution: [8, 8] });
  assert.equal(shell.players.Me.score, 5);
  assert.equal(shell.players.Bob.score, 4);
  assert.ok(note.textContent.includes('TIMEOUT_LABEL_1/3'));
  assert.equal(gameOverCalls.length, 0);

  adapter.dispose?.();
});

test('E8-04 非数独游戏 round_resume 外壳分发行为不受影响（未收窄改坏 handleRoundMsg）', () => {
  const calls = [];
  const dummyAdapter = {
    gameType: '24', label: '24', onMessage: () => false,
    renderRound: (payload) => calls.push(payload),
  };
  const { shell } = makeFullShell(dummyAdapter);
  shell.handleMsg({ type: 'round_resume', round: 2, cards: [3, 3, 8, 8], players: [{ name: 'Me' }] });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].cards, [3, 3, 8, 8]);
});
