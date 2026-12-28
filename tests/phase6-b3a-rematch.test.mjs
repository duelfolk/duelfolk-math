// Phase 6 B3a behavior 层测试：真实 import 并执行 mp-client / 24 Competition / raceGameOverHtml
// 覆盖：
//   1. MpShell（gameType='24'）在 duel 非观战非 relay 下结算层出现 Rematch 入口，点击发
//      request_rematch、不回大厅、不关弹窗、进入 disabled 等待态且防连点；
//      rematch_vote 更新 votes/total 进度而不开局；rematch_started 关弹窗不关 WS，
//      随后 new_round 驱动 adapter.renderRound 渲染新牌面并恢复 active。
//   2. 非 duel24 / competition 模式 / relay / 观战者场景不误发 request_rematch，保持原回大厅行为。
//   3. 24 真实客户端 Competition（不经过 mp-client 的独立入口）同样具备完整 rematch 闭环与防连点，
//      raceGameOverHtml 输出 i18n 文案与投票状态区；leave 清空 roomMode 与投票状态。
//   4. 6 语言词典均含新增 4 个 key，且 progress 模板保留 {votes}/{total} 占位符。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';

register('./_ts-resolve-hook.mjs', import.meta.url);

const ROOT = path.resolve(import.meta.dirname, '..');
const LANGS = ['en', 'zh', 'ja', 'es', 'fr', 'de'];
const REMATCH_KEYS = ['mg.mp_rematch_btn', 'mg.mp_rematch_waiting_btn', 'mg.mp_rematch_progress', 'mg.mp_rematch_hint'];

function flatDict(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') flatDict(v, `${prefix}${k}.`, out);
    else out[`${prefix}${k}`] = String(v);
  }
  return out;
}

const DICTS = {};
for (const l of LANGS) {
  DICTS[l] = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${l}.json`), 'utf8'));
}
const EN_FLAT = flatDict(DICTS.en);

globalThis.location = { host: 'numeriduel.com', protocol: 'https:', origin: 'https://numeriduel.com', search: '' };
globalThis.window = {
  location: globalThis.location,
  i18n: {
    getLang: () => 'en',
    t(key, vars) {
      const raw = EN_FLAT[key] ?? key;
      return String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
    },
  },
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() { return true; },
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

function escapeText(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function decodeText(s) {
  return String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

class FakeEl {
  constructor(tag = 'div') {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.style = {};
    this.attrs = {};
    this.listeners = {};
    this.disabled = false;
    this._text = '';
    this._innerHTML = '';
    this.id = '';
    this._className = '';
    this._cls = new Set();
    const self = this;
    this.classList = {
      add: (...cs) => cs.forEach((c) => { self._cls.add(c); self._syncClass(); }),
      remove: (...cs) => cs.forEach((c) => { self._cls.delete(c); self._syncClass(); }),
      contains: (c) => self._cls.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !self._cls.has(c) : !!force;
        if (on) self._cls.add(c); else self._cls.delete(c);
        self._syncClass();
        return on;
      },
    };
  }
  _syncClass() { this._className = [...this._cls].join(' '); }
  set className(v) {
    this._className = String(v || '');
    this._cls = new Set(this._className.split(/\s+/).filter(Boolean));
  }
  get className() { return this._className; }
  set textContent(v) { this._text = v == null ? '' : String(v); this._innerHTML = escapeText(this._text); }
  get textContent() { return this._text; }
  set innerHTML(v) {
    this._innerHTML = String(v);
    this._text = '';
    this.children = [];
    parseHtmlInto(this, String(v));
  }
  get innerHTML() { return this._innerHTML; }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'id') this.id = String(v);
    if (k === 'class') this.className = String(v);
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
  click() {
    if (this.disabled) return; // 与真实浏览器一致：disabled 按钮不派发 click
    for (const fn of this.listeners.click || []) fn({ type: 'click', target: this });
  }
  matches(sel) {
    if (sel.startsWith('#')) return this.id === sel.slice(1);
    if (sel.startsWith('.')) return this.classList.contains(sel.slice(1));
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

function parseHtmlInto(root, html) {
  const stack = [root];
  const re = /<\/?([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const tok = m[0];
    if (tok.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (m[1]) {
      const el = new FakeEl(m[1]);
      const attrs = m[2] || '';
      const idM = attrs.match(/\bid="([^"]*)"/);
      if (idM) el.id = idM[1];
      const clsM = attrs.match(/\bclass="([^"]*)"/);
      if (clsM) el.className = clsM[1];
      stack[stack.length - 1].appendChild(el);
      if (!/^(br|hr|img|input|meta|link)$/i.test(m[1]) && !tok.endsWith('/>')) stack.push(el);
    } else if (m[3] !== undefined) {
      const t = decodeText(m[3]);
      if (t.trim()) stack[stack.length - 1]._text += t;
    }
  }
}

globalThis.document = {
  documentElement: { lang: 'en' },
  head: new FakeEl('head'),
  body: new FakeEl('body'),
  createElement: (tag) => new FakeEl(tag),
  addEventListener() {},
  removeEventListener() {},
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
};

const { MpShell } = await import('../src/games/_shared/mp-client.ts');
const { Competition } = await import('../src/games/24-game/competition.ts');
const { raceGameOverHtml } = await import('../src/games/24-game/render.ts');

function makeFakeWs() {
  const sent = [];
  return {
    readyState: 1,
    sent,
    closed: false,
    send(data) { sent.push(JSON.parse(data)); },
    close() { this.closed = true; this.readyState = 3; },
  };
}

function makeMpShell(gameType = '24') {
  const rendered = [];
  const adapter = {
    label: '24', gameType, raceMax: 2,
    onMessage: () => false,
    renderRound: (payload, ctx, boardEl) => rendered.push({ payload, ctx, boardEl }),
  };
  const shell = new MpShell(adapter, {});
  const root = new FakeEl('div');
  const lobbyEl = new FakeEl('div');
  lobbyEl.classList.add('show');
  const modalEl = new FakeEl('div');
  const box = new FakeEl('div');
  box.id = 'mpModalBox';
  modalEl.appendChild(box);
  const boardEl = new FakeEl('div');
  root.appendChild(lobbyEl);
  root.appendChild(modalEl);
  root.appendChild(boardEl);
  shell.root = root;
  shell.lobbyEl = lobbyEl;
  shell.modalEl = modalEl;
  shell.boardEl = boardEl;
  shell.myName = 'Me';
  shell.room = 'ABCDE';
  shell.spectator = false;
  shell.showRoomView = () => {}; // 隔离大厅表单 DOM，专注 rematch 状态机
  const ws = makeFakeWs();
  shell.ws = ws;
  let lobbyOpened = 0;
  shell.openLobby = () => { lobbyOpened++; shell.lobbyEl.classList.add('show'); };
  return { shell, rendered, ws, lobbyOpenedCount: () => lobbyOpened };
}

function mpIntoDuelGame() {
  const h = makeMpShell('24');
  const { shell } = h;
  shell.handleMsg({ type: 'room_joined', code: 'ABCDE', name: 'Me' });
  shell.lobbyEl.classList.remove('show');
  shell.handleMsg({ type: 'room_info', mode: 'duel', maxPlayers: 2, hostName: 'Me', players: [{ name: 'Me', score: 0 }, { name: 'Bob', score: 0 }] });
  shell.lobbyEl.classList.remove('show');
  shell.handleMsg({ type: 'new_round', mode: 'duel', round: 5, maxRounds: 5, timeLimit: 30, cards: [1, 2, 3, 4], players: [{ name: 'Me' }, { name: 'Bob' }] });
  h.rendered.length = 0;
  shell.handleMsg({ type: 'game_over', mode: 'duel', ranking: [{ name: 'Me', rank: 1, solved: 5 }, { name: 'Bob', rank: 2, solved: 3 }] });
  return h;
}

test('B3a MpShell duel 24 非观战：#mpAgain 显示 Rematch，点击发 request_rematch 并进入等待态（不回大厅、不关 WS）', () => {
  const h = mpIntoDuelGame();
  const { shell, ws } = h;
  const again = shell.modalEl.querySelector('#mpAgain');
  const home = shell.modalEl.querySelector('#mpHome');
  assert.ok(again, 'duel 24 结算弹窗渲染 #mpAgain');
  assert.equal(shell.modalEl.classList.contains('show'), true);
  assert.equal(again.textContent, EN_FLAT['mg.mp_rematch_btn']);
  assert.ok(home && home.textContent === EN_FLAT['mg.shared_back'], 'Back 按钮走 i18n mg.shared_back');
  assert.ok(shell.modalEl.querySelector('#mpRematchStatus'), '渲染投票状态提示区');

  again.click();
  assert.deepEqual(ws.sent.filter((m) => m.type === 'request_rematch'), [{ type: 'request_rematch' }], '发送一次 request_rematch');
  assert.equal(h.lobbyOpenedCount(), 0, '点击后不调用 openLobby 回大厅');
  assert.equal(shell.modalEl.classList.contains('show'), true, '等待对手期间保留结算弹窗');
  assert.equal(again.disabled, true, '按钮进入禁用态防连点');
  assert.equal(again.textContent, EN_FLAT['mg.mp_rematch_waiting_btn']);
  assert.equal(ws.closed, false, '不关闭 WebSocket');

  // 模拟重复点击/双击：disabled 与 requestRematch 内部幂等双重保护
  again.click();
  assert.equal(shell.requestRematch(), false, '重复调用 requestRematch 幂等返回 false');
  assert.equal(ws.sent.filter((m) => m.type === 'request_rematch').length, 1, '不会重复发送 request_rematch');
});

test('B3a MpShell rematch_vote 更新进度不误开局；rematch_started 关 modal 后由 new_round 重渲染棋盘并恢复交互', () => {
  const h = mpIntoDuelGame();
  const { shell, ws, rendered } = h;
  shell.modalEl.querySelector('#mpAgain').click();
  rendered.length = 0;

  shell.handleMsg({ type: 'rematch_vote', name: 'Me', votes: 1, total: 2, voters: ['Me'] });
  const st1 = shell.modalEl.querySelector('#mpRematchStatus');
  assert.equal(st1.textContent, 'Rematch votes: 1/2', 'rematch_vote 显示 1/2 投票进度');
  assert.equal(shell.modalEl.classList.contains('show'), true, 'rematch_vote 不关结算弹窗');
  assert.equal(rendered.length, 0, 'rematch_vote 不触发 renderRound 误开局');

  shell.handleMsg({ type: 'rematch_vote', name: 'Bob', votes: 2, total: 2, voters: ['Me', 'Bob'] });
  assert.equal(st1.textContent, 'Rematch votes: 2/2', '对手投票后进度更新为 2/2');
  assert.equal(rendered.length, 0, '对手投票也不误当开局');

  shell.handleMsg({ type: 'rematch_started' });
  assert.equal(shell.modalEl.classList.contains('show'), false, 'rematch_started 关闭结算弹窗');
  assert.equal(ws.closed, false, 'rematch_started 不关闭 WS');
  assert.equal(shell.room, 'ABCDE', 'rematch_started 不重开房/不清房间号');

  shell.handleMsg({ type: 'new_round', mode: 'duel', round: 1, maxRounds: 5, timeLimit: 30, cards: [3, 4, 8, 1], players: [{ name: 'Me', score: 0 }, { name: 'Bob', score: 0 }] });
  assert.equal(rendered.length, 1, '随后 new_round 驱动 adapter.renderRound 一次');
  assert.deepEqual(rendered[0].payload.cards, [3, 4, 8, 1], '新牌面 cards 原样传给 renderRound');
  assert.equal(shell.active, true, '外壳恢复 active=true 可交互');
  assert.equal(shell.modalEl.classList.contains('show'), false);

  // 再来一局结束后入口可再次投票（投票态已复位）
  shell.handleMsg({ type: 'game_over', mode: 'duel', ranking: [{ name: 'Me', rank: 2 }, { name: 'Bob', rank: 1 }] });
  const again2 = shell.modalEl.querySelector('#mpAgain');
  assert.equal(again2.disabled, false, '新一轮终局按钮重新启用');
  again2.click();
  assert.equal(ws.sent.filter((m) => m.type === 'request_rematch').length, 2, '第二局 rematch 可再次发送');
});

test('B3a MpShell 非 duel24 / competition 模式 / relay / 观战者不误发 request_rematch，维持原回大厅行为', () => {
  const cases = [
    { name: 'sudoku duel', setup: (s) => { s.handleMsg({ type: 'room_info', mode: 'duel', players: [] }); s.handleMsg({ type: 'game_over', ranking: [] }); }, gameType: 'sudoku' },
    { name: '24 competition', setup: (s) => { s.handleMsg({ type: 'room_info', mode: 'competition', players: [] }); s.handleMsg({ type: 'game_over', ranking: [] }); }, gameType: '24' },
    { name: '24 relay', setup: (s) => { s.handleMsg({ type: 'room_info', mode: 'duel', players: [] }); s.relay = true; s.handleMsg({ type: 'game_over', ranking: [] }); }, gameType: '24' },
    { name: '24 spectator', setup: (s) => { s.handleMsg({ type: 'room_info', mode: 'duel', players: [] }); s.spectator = true; s.handleMsg({ type: 'game_over', ranking: [] }); }, gameType: '24' },
  ];
  for (const c of cases) {
    const h = makeMpShell(c.gameType);
    c.setup(h.shell);
    assert.equal(h.shell.canRematch(), false, `${c.name} canRematch 为 false`);
    const again = h.shell.modalEl.querySelector('#mpAgain');
    assert.ok(again, `${c.name} 仍保留 #mpAgain`);
    assert.equal(again.textContent, EN_FLAT['common.play_again'], `${c.name} 文案保持普通再来一局`);
    assert.equal(h.shell.modalEl.querySelector('#mpRematchStatus'), null, `${c.name} 不渲染 rematch 提示区`);
    again.click();
    assert.equal(h.ws.sent.filter((m) => m.type === 'request_rematch').length, 0, `${c.name} 不发 request_rematch`);
    assert.equal(h.lobbyOpenedCount(), 1, `${c.name} 维持原点击回大厅行为`);
    assert.equal(h.shell.modalEl.classList.contains('show'), false, `${c.name} 点击关闭结算弹窗`);
  }
});

function make24Comp() {
  const events = { roundStarts: [], gameOvers: [], rematchVotes: [], rematchStarted: 0, overModalOpens: 0 };
  const comp = new Competition({
    onPlayersChanged() {}, onRoomReady() {},
    onRoundStart: (p) => events.roundStarts.push(p),
    onProgress() {}, onRoundResult() {},
    onGameOver: (p) => events.gameOvers.push(p),
    onTimer() {}, onError() {}, onChat() {}, onSpectator() {}, onSelfSpectator() {},
    onRematchVote: (p) => events.rematchVotes.push(p),
    onRematchStarted: () => { events.rematchStarted++; },
  });
  comp.myName = 'Me';
  comp.room = 'ABCDE';
  const ws = makeFakeWs();
  comp.ws = ws;
  return { comp, ws, events };
}

test('B3a 24 真实 Competition：duel 24 闭环 rematch，requestRematch 幂等，rematch_started 后 new_round 恢复作答', () => {
  const { comp, ws, events } = make24Comp();
  comp.handleMsg({ type: 'room_joined', code: 'ABCDE', name: 'Me' });
  comp.handleMsg({ type: 'room_info', mode: 'duel', maxPlayers: 2, players: [{ name: 'Me' }, { name: 'Bob' }] });
  comp.handleMsg({ type: 'new_round', mode: 'duel', round: 5, maxRounds: 5, timeLimit: 30, cards: [2, 4, 6, 8], players: [{ name: 'Me' }, { name: 'Bob' }] });
  comp.submit(true, '(2+4)*6-8'); // 触发 waiting=true 模拟已交卷等待
  assert.equal(comp.waiting, true);
  ws.sent.length = 0; // 忽略 submit_answer 本身的发包记录

  comp.handleMsg({ type: 'game_over', mode: 'duel', ranking: [{ name: 'Me', rank: 1 }, { name: 'Bob', rank: 2 }] });
  assert.equal(events.gameOvers.length, 1);
  assert.equal(comp.canRematch, true, '24 Competition duel 非观战 canRematch=true');

  const { html } = raceGameOverHtml(events.gameOvers[0], { myName: 'Me', displayCap: 2, demo: comp.demo, canRematch: comp.canRematch });
  assert.ok(html.includes('id="goAgain"') && html.includes(EN_FLAT['mg.mp_rematch_btn']), '24 结算 HTML 含 i18n Rematch 按钮');
  assert.ok(html.includes(`id="goHome">${EN_FLAT['mg.shared_back']}</button>`), '24 Back 按钮 i18n');
  assert.ok(html.includes('id="goRematchStatus"'), '24 结算 HTML 含投票提示节点');

  assert.equal(comp.requestRematch(), true);
  assert.equal(comp.requestRematch(), false, '本地幂等拒绝重复投票');
  assert.deepEqual(ws.sent, [{ type: 'request_rematch' }], 'WS 只收到一次 request_rematch');

  comp.handleMsg({ type: 'rematch_vote', name: 'Me', votes: 1, total: 2, voters: ['Me'] });
  comp.handleMsg({ type: 'rematch_vote', name: 'Bob', votes: 2, total: 2, voters: ['Me', 'Bob'] });
  assert.equal(events.rematchVotes.length, 2, 'rematch_vote 透传给 UI 回调');
  assert.deepEqual({ votes: events.rematchVotes[1].votes, total: events.rematchVotes[1].total }, { votes: 2, total: 2 });
  assert.equal(events.roundStarts.length, 1, 'rematch_vote 不触发 onRoundStart');
  assert.equal(events.rematchStarted, 0, '双方投齐前不触发 rematch_started');

  comp.handleMsg({ type: 'rematch_started' });
  assert.equal(events.rematchStarted, 1, 'rematch_started 触发一次回调');
  assert.equal(ws.closed, false, '不关 WS');
  assert.equal(comp.waiting, false, '清除上一局 waiting 残留');

  comp.handleMsg({ type: 'new_round', mode: 'duel', round: 1, maxRounds: 5, timeLimit: 30, cards: [1, 3, 4, 6], players: [{ name: 'Me' }, { name: 'Bob' }] });
  assert.equal(events.roundStarts.length, 2, 'new_round 触发 onRoundStart');
  assert.deepEqual(events.roundStarts[1].cards, [1, 3, 4, 6]);
  assert.equal(comp.active, true);
  assert.equal(comp.waiting, false, '新局可重新提交作答');
  assert.equal(comp.rematchVoted, false, '新局投票状态复位');

  // 切房/退房清空 roomMode 与投票状态
  comp.leave(true);
  assert.equal(comp.roomMode, '');
  assert.equal(comp.rematchVoted, false);
  assert.equal(comp.canRematch, false);
});

test('B3a 24 Competition competition 房 / 观战者 canRematch=false，requestRematch 不发包；非 rematch raceGameOverHtml 用普通文案', () => {
  const { comp, ws } = make24Comp();
  comp.handleMsg({ type: 'room_info', mode: 'competition', players: [{ name: 'Me' }] });
  assert.equal(comp.canRematch, false);
  assert.equal(comp.requestRematch(), false);
  comp.handleMsg({ type: 'room_info', mode: 'duel', players: [{ name: 'Me' }] });
  comp.spectator = true;
  assert.equal(comp.canRematch, false, '观战者即使 duel 也不允许 rematch');
  assert.equal(comp.requestRematch(), false);
  assert.equal(ws.sent.length, 0, '非支持场景 WS 零发送');

  comp.spectator = false;
  const { html } = raceGameOverHtml({ ranking: [] }, { myName: 'Me', displayCap: 2, demo: false, canRematch: false });
  assert.ok(html.includes(EN_FLAT['common.play_again']), '非 duel24 保持 Play Again 文案');
  assert.ok(!html.includes('id="goRematchStatus"'));
});

test('B3a i18n 完整性：6 语言字典与 additions 均含 4 个新 key，progress 含 {votes}/{total} 占位', () => {
  for (const lang of LANGS) {
    for (const key of REMATCH_KEYS) {
      const parts = key.split('.');
      const val = parts.reduce((o, k) => (o ? o[k] : undefined), DICTS[lang]);
      assert.equal(typeof val, 'string', `${lang} 缺 ${key}`);
      assert.ok(val.trim().length > 0, `${lang} ${key} 非空`);
    }
    assert.ok(DICTS[lang].mg.mp_rematch_progress.includes('{votes}') && DICTS[lang].mg.mp_rematch_progress.includes('{total}'), `${lang} progress 占位符完整`);
    assert.equal(DICTS[lang].mg.mp_rematch_btn.includes('{'), false, `${lang} btn 无未替换占位`);
  }
});
