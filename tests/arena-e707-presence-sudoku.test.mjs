// E7-07 behavior 层测试：真实 import 并执行 mp-client / Competition / sudoku adapter 的消息与渲染行为
// 覆盖：
//   1. MpShell 收到 opponent_leave 展示离线提示，opponent_rejoined 展示恢复提示并自动收起，new_round/round_resume 清除；
//      本地自动重连提示（reconnecting=true）不被对手掉线提示覆盖。
//   2. Competition（24 点）收到 opponent_leave 通过 onReconnect 抛出带 text 的提示，round_resume/new_round/opponent_rejoined 复位；
//      本地重连期间不覆盖本地重连提示。
//   3. sudoku adapter 在 payload.solution 缺省时正常 renderRound，点击空格仍向 DO 发 sudoku_place；
//      sudoku_game_over 返回 true 消费帧、给出单盘胜负/平局过渡提示（不弹大结算层挡下一盘），sudoku_timeout 给出超时过渡提示，
//      且复盘帧携带的 solution 不被写入进行中作答状态。
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./_ts-resolve-hook.mjs', import.meta.url);

// 仅桩掉未被测路径引用的 killer-sudoku/engine（该引擎存在非 type 修饰的 Puzzle 类型导入，Node strip-types 无法直接装载）
const killerStubHook = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier.includes('killer-sudoku/engine')) return { url: 'stub:killer-sudoku-engine', shortCircuit: true };
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  if (url === 'stub:killer-sudoku-engine') return { format: 'module', shortCircuit: true, source: 'export function generateKiller() { throw new Error("not used in E7-07 tests"); }' };
  return nextLoad(url, context);
}
`;
register('data:text/javascript,' + encodeURIComponent(killerStubHook), import.meta.url);

const LABELS = {
  'mg.g24_daily_offline': 'OFFLINE_LABEL',
  'mg.shared_keep_playing': 'KEEP_PLAYING_LABEL',
  'mg.mp_reconnecting': 'RECONNECTING_LABEL',
  'mg.mp_reconnect_failed': 'RECONNECT_FAILED_LABEL',
  'player.opp': 'OPP_LABEL',
  'status.draw': 'DRAW_LABEL',
  'mg.mp_you_won_short': 'YOU_WON_LABEL',
  'mg.mp_sudoku_board_timeout': 'TIMEOUT_LABEL_{round}/{max}',
  'mg.mp_sudoku_board_done': 'DONE_LABEL_{round}/{max}',
  'mg.mp_sudoku_board_wrong': '{n}_WRONG',
  'mg.mp_sudoku_all_done': 'ALL_DONE_LABEL',
  'mg.mp_sudoku_tap_hint': 'TAP_HINT',
  'mg.mp_sudoku_grid_rule': 'GRID_RULE',
  'mg.mp_sudoku_relay_rule': 'RELAY_RULE',
};

globalThis.location = { host: 'numeriduel.com', protocol: 'https:' };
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
  constructor(tag = 'div', doc = null) {
    this.tagName = String(tag).toUpperCase();
    this.doc = doc;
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
    };
  }
  set innerHTML(v) { this._innerHTML = String(v); if (v === '') this.children = []; }
  get innerHTML() { return this._innerHTML; }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'id') this.id = String(v);
    if (k.startsWith('data-')) {
      const dk = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[dk] = String(v);
    }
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
    if (sel.startsWith('.')) return String(this.className || '').split(/\s+/).includes(sel.slice(1)) || this.classList.contains(sel.slice(1));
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
  createElement: (tag) => new FakeEl(tag, globalThis.document),
  addEventListener() {},
  getElementById: () => null,
  querySelector: () => null,
};

const { MpShell } = await import('../src/games/_shared/mp-client.ts');
const { Competition } = await import('../src/games/24-game/competition.ts');
const { createSudokuAdapter } = await import('../src/games/_shared/mp-adapters/sudoku.ts');

function makeMpShell() {
  const adapter = { label: 'S', raceMax: 2, onMessage: () => false, renderRound() {} };
  const shell = new MpShell(adapter, {});
  const root = new FakeEl('div');
  const recon = new FakeEl('div');
  recon.id = 'mpRecon';
  recon.setAttribute('id', 'mpRecon');
  recon.dataset.show = '0';
  recon.dataset.fail = '0';
  root.appendChild(recon);
  shell.root = root;
  shell.lobbyEl = new FakeEl('div');
  shell.modalEl = new FakeEl('div');
  return { shell, recon };
}

test('E7-07 MpShell opponent_leave 显示对手离线提示、opponent_rejoined 提示并自动收起、开局/恢复帧清除', async () => {
  const { shell, recon } = makeMpShell();
  try {
    shell.handleMsg({ type: 'opponent_leave', name: 'Bob' });
    assert.equal(recon.dataset.show, '1');
    assert.equal(recon.dataset.opp, '1');
    assert.ok(recon.textContent.includes('Bob') && recon.textContent.includes('OFFLINE_LABEL'), '显示昵称+离线提示: ' + recon.textContent);

    shell.handleMsg({ type: 'opponent_rejoined', name: 'Bob' });
    assert.equal(recon.dataset.show, '1');
    assert.ok(recon.textContent.includes('Bob') && recon.textContent.includes('KEEP_PLAYING_LABEL'), '显示重连恢复提示: ' + recon.textContent);
    assert.ok(shell.oppBannerTimer, '重连提示安排自动收起');

    // 4s 自动收起逻辑：直接推进验证（定时器回调内部检查非本地重连）
    clearTimeout(shell.oppBannerTimer);
    shell.oppBannerTimer = null;
    shell.setOpponentBanner(null);
    assert.equal(recon.dataset.show, '0');

    // 再次离线 → round_resume / new_round 立即清除标记
    shell.handleMsg({ type: 'opponent_leave', name: 'Bob' });
    assert.equal(recon.dataset.show, '1');
    shell.handleRoundMsg = () => {}; // 隔离外壳后续 DOM 计时副作用，仅验证 handleMsg 顶部的状态清除
    shell.handleMsg({ type: 'round_resume', round: 2, timeLimit: 20 });
    assert.equal(recon.dataset.show, '0');
    assert.equal(recon.dataset.opp, '0');
    assert.equal(shell.oppOfflineName, null);

    shell.handleMsg({ type: 'opponent_leave', name: 'Bob' });
    shell.handleMsg({ type: 'new_round', round: 3 });
    assert.equal(recon.dataset.show, '0');
    assert.equal(shell.oppOfflineName, null);
  } finally {
    if (shell.oppBannerTimer) clearTimeout(shell.oppBannerTimer);
  }
});

test('E7-07 MpShell 本地自动重连提示优先，不被 opponent_leave 覆盖', () => {
  const { shell, recon } = makeMpShell();
  shell.reconnecting = true;
  shell.setReconnectUI(true, false, 3000);
  const localText = recon.textContent;
  assert.ok(localText.includes('RECONNECTING_LABEL'));
  shell.handleMsg({ type: 'opponent_leave', name: 'Bob' });
  assert.equal(recon.textContent, localText, '本地重连提示不被对手离线提示覆盖');
  assert.equal(shell.oppOfflineName, 'Bob', '内部仍记录对手离线状态');
});

test('E7-07 24 点 Competition opponent_leave 经 onReconnect 展示提示，round_resume/new_round/rejoined 复位且不覆盖本地重连', () => {
  const reconStates = [];
  const comp = new Competition({
    onPlayersChanged() {}, onRoomReady() {}, onRoundStart() {}, onProgress() {}, onRoundResult() {}, onGameOver() {},
    onTimer() {}, onError() {}, onChat() {}, onSpectator() {}, onSelfSpectator() {},
    onReconnect: (s) => reconStates.push(s),
  });
  comp.active = true;
  comp.handleMsg({ type: 'opponent_leave', name: 'Alice' });
  assert.equal(reconStates.length, 1);
  assert.equal(reconStates[0].show, true);
  assert.equal(reconStates[0].failed, false);
  assert.ok(reconStates[0].text.includes('Alice') && reconStates[0].text.includes('OFFLINE_LABEL'));

  // round_resume 复位
  comp.handleMsg({ type: 'round_resume', round: 1, cards: [3, 3, 8, 8], timeLimit: 25, players: [] });
  assert.equal(reconStates[reconStates.length - 1].show, false, 'round_resume 后收起对手离线提示');

  // new_round 复位
  comp.handleMsg({ type: 'opponent_leave', name: 'Alice' });
  comp.handleMsg({ type: 'new_round', round: 2, cards: [4, 5, 6, 7], timeLimit: 30, players: [] });
  assert.equal(reconStates[reconStates.length - 1].show, false, 'new_round 后收起对手离线提示');

  // opponent_rejoined 复位
  comp.handleMsg({ type: 'opponent_leave', name: 'Alice' });
  comp.handleMsg({ type: 'opponent_rejoined', name: 'Alice' });
  assert.equal(reconStates[reconStates.length - 1].show, false);

  // 本地重连中不覆盖本地重连提示
  const nBefore = reconStates.length;
  comp.reconnecting = true;
  comp.handleMsg({ type: 'opponent_leave', name: 'Alice' });
  assert.equal(reconStates.length, nBefore);
});

test('E7-07 sudoku renderRound 无 solution 正常渲染且点击走 DO 上报；sudoku_game_over/sudoku_timeout 给过渡反馈且不消费为开局', () => {
  const adapter = createSudokuAdapter({ gameType: 'sudoku-4x4', label: '4x4', size: 4 });
  const tableWrap = new FakeEl('div');
  const boardEl = new FakeEl('div');
  tableWrap.appendChild(boardEl);
  const sent = [];
  const shell = { relay: false, round: 2, maxRounds: 5, room: null, boardEl, sendAction: (a) => sent.push(a) };
  // 4x4 题面无 solution（E7-05 后 DO 帧真实形态）
  const puzzle = [1, 0, 0, 4, 0, 4, 1, 0, 0, 1, 4, 0, 4, 0, 0, 2];

  adapter.renderRound({ puzzle, size: 4 }, {}, boardEl, shell);
  assert.equal(boardEl.children.length, 2, '棋盘 wrap + 提示 p 正常渲染');
  const gridWrap = boardEl.children[0];
  assert.equal(gridWrap.children.length, 16, '16 格全部渲染');

  // 点击首个空格（index 1）两次→数值循环，至少首次应发送 sudoku_place value=1，不依赖 solution
  const cell1 = gridWrap.children[1];
  cell1.click();
  assert.deepEqual(sent[0], { type: 'sudoku_place', index: 1, value: 1 }, 'DO 模式下无 solution 仍正常逐格上报');
  assert.equal(cell1.textContent, '1');

  // 单盘结束：sudoku_game_over 由 adapter 消费（返回 true），给胜方反馈且不触发外壳大结算/空转发
  const rWin = adapter.onMessage({ type: 'sudoku_game_over', winner: 0, winnerName: 'Me', players: [{ name: 'Me' }, { name: 'Bob' }], solution: [1, 2] }, shell);
  assert.equal(rWin, true, 'sudoku_game_over 必须返回 true 消费，不再静默落到 handleRoundMsg');
  let note = tableWrap.querySelector('.md-practice-note');
  assert.ok(note && note.textContent.includes('YOU_WON_LABEL') && note.textContent.includes('KEEP_PLAYING_LABEL'), '胜者提示: ' + (note && note.textContent));

  adapter.onMessage({ type: 'sudoku_game_over', winner: 'draw', winnerName: null, players: [], solution: [3, 4] }, shell);
  note = tableWrap.querySelector('.md-practice-note');
  assert.ok(note.textContent.includes('DRAW_LABEL'), '平局提示: ' + note.textContent);

  adapter.onMessage({ type: 'sudoku_game_over', winner: 1, winnerName: 'Bob', players: [{ name: 'Me' }, { name: 'Bob' }], solution: [5, 6] }, shell);
  note = tableWrap.querySelector('.md-practice-note');
  assert.ok(note.textContent.includes('Bob'), '对手获胜提示带对手名: ' + note.textContent);
  assert.ok(!note.textContent.includes('YOU_WON_LABEL'));

  // 单盘超时复盘帧：返回 true 并给 timeout 过渡提示
  const rTimeout = adapter.onMessage({ type: 'sudoku_timeout', round: 2, maxRounds: 5, solution: [9, 9] }, shell);
  assert.equal(rTimeout, true);
  note = tableWrap.querySelector('.md-practice-note');
  assert.ok(note.textContent.includes('TIMEOUT_LABEL_2/5'), '超时提示含 round/max: ' + note.textContent);

  // 复盘帧未污染进行中作答：继续点击仍只发 sudoku_place
  const sentBefore = sent.length;
  gridWrap.children[2].click();
  assert.equal(sent.length, sentBefore + 1);
  assert.equal(sent[sent.length - 1].type, 'sudoku_place');
});

test('E7-07 集成路径：MpShell.handleMsg 收到无 solution 开局 + sudoku_game_over 均走真实 adapter，不静默丢弃', () => {
  const adapter = createSudokuAdapter({ gameType: 'sudoku-4x4', label: '4x4', size: 4 });
  const tableWrap = new FakeEl('div');
  const boardEl = new FakeEl('div');
  tableWrap.appendChild(boardEl);
  const root = new FakeEl('div');
  const shell = new MpShell(adapter, {});
  shell.root = root;
  shell.lobbyEl = new FakeEl('div');
  shell.boardEl = boardEl;
  shell.relay = false;
  shell.round = 1;
  shell.maxRounds = 5;
  shell.myName = 'Me';

  shell.handleMsg({ type: 'sudoku_new_game', round: 1, maxRounds: 5, puzzle: [1, 0, 0, 4, 0, 4, 1, 0, 0, 1, 4, 0, 4, 0, 0, 2], timeLimit: 120 });
  assert.equal(boardEl.children[0]?.children.length, 16, 'sudoku_new_game 经 handleRoundMsg 驱动 adapter.renderRound 渲染出 16 格');

  shell.handleMsg({ type: 'sudoku_game_over', winner: 'draw', players: [] });
  const note = tableWrap.querySelector('.md-practice-note');
  assert.ok(note && note.textContent.includes('DRAW_LABEL'), 'MpShell 完整链路下 sudoku_game_over 产生回合过渡提示');
});
