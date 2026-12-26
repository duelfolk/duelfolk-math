import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canUseArenaFullscreen,
  toggleArenaFullscreen,
  canUseHaptics,
  isHapticsEnabled,
  setHapticsEnabled,
  hapticTick,
  getCapabilityStrings,
} from '../src/games/_shared/arena-capabilities.ts';
import {
  PWA_INSTALL_DISMISS_KEY,
  PWA_INSTALL_DISMISS_MS,
  isStandaloneMode,
  isProtectedInviteLanding,
  isDismissedRecently,
  shouldShowInstallPrompt,
  getInstallNudgeCopy,
  isIosDevice,
  initPwaInstallNudge,
} from '../src/games/_shared/pwa-install-nudge.ts';

test('T9 N manifest 颜色与 start_url 首屏 #F4F5F9 一致且为 PNG 图标', () => {
  const raw = fs.readFileSync(path.resolve('public/manifest.webmanifest'), 'utf8');
  const m = JSON.parse(raw);
  assert.equal(m.background_color, '#F4F5F9');
  assert.equal(m.theme_color, '#F4F5F9');
  assert.ok(m.start_url.startsWith('/'));
  assert.ok(m.icons.length >= 2);
  for (const ic of m.icons) assert.ok(!String(ic.src).startsWith('data:'), ic.src);
  const tpl = fs.readFileSync(path.resolve('src/games/_shared/pwa-install-nudge.ts'), 'utf8');
  assert.ok(!tpl.includes('backdrop-filter'));
});

test('T9 N Fullscreen 特性检测与异常兜底', async () => {
  const goodDoc = { documentElement: { requestFullscreen() { calls++; return Promise.resolve(); } }, fullscreenEnabled: true };
  let calls = 0;
  assert.equal(canUseArenaFullscreen(goodDoc), true);
  toggleArenaFullscreen(goodDoc);
  await new Promise(r => setTimeout(r, 5));
  assert.equal(calls, 1);

  const noApiDoc = { documentElement: {}, fullscreenEnabled: true };
  assert.equal(canUseArenaFullscreen(noApiDoc), false);

  const disabledDoc = { documentElement: { requestFullscreen() { throw new Error('no'); } }, fullscreenEnabled: false };
  assert.equal(canUseArenaFullscreen(disabledDoc), false);

  const throwDoc = { documentElement: { requestFullscreen() { throw new Error('sync'); } }, fullscreenEnabled: true };
  assert.doesNotThrow(() => toggleArenaFullscreen(throwDoc));

  const rejectDoc = { documentElement: { requestFullscreen() { return Promise.reject(new Error('denied')); } }, fullscreenEnabled: true };
  assert.doesNotThrow(() => toggleArenaFullscreen(rejectDoc));
  await new Promise(r => setTimeout(r, 10));
});

test('T9 N Haptics 12ms、独立开关与低动效强制静默', () => {
  const store = new Map();
  const vibrateCalls = [];
  const win = {
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    navigator: { vibrate(ms) { vibrateCalls.push(ms); return true; } },
    matchMedia: () => ({ matches: false }),
    document: { documentElement: { dataset: {} } },
  };
  assert.equal(canUseHaptics(win), true);
  assert.equal(isHapticsEnabled(win), true);
  assert.equal(hapticTick(win, 12, win.document), true);
  assert.deepEqual(vibrateCalls, [12]);

  setHapticsEnabled(win, false);
  assert.equal(hapticTick(win, 12, win.document), false);
  setHapticsEnabled(win, true);
  store.set('arena-motion', 'reduced');
  assert.equal(hapticTick(win, 12, win.document), false);
  store.set('arena-motion', 'full');
  win.matchMedia = () => ({ matches: true });
  assert.equal(hapticTick(win, 12, win.document), false);
  win.matchMedia = () => ({ matches: false });
  win.document.documentElement.dataset.motion = 'reduced';
  assert.equal(hapticTick(win, 12, win.document), false);
  win.document.documentElement.dataset.motion = 'full';
  assert.equal(hapticTick(win, 12, win.document), true);
  assert.equal(canUseHaptics({ navigator: {} }), false);
  assert.equal(canUseHaptics({ navigator: { vibrate: 'x' } }), false);
});

test('T9 N 安装提示展示矩阵：standalone/邀请/0局/30天记忆', () => {
  const base = { standalone: false, protectedLanding: false, completedGames: 1, dismissedAt: null, now: 1_700_000_000_000 };
  assert.equal(shouldShowInstallPrompt(base), true);
  assert.equal(shouldShowInstallPrompt({ ...base, standalone: true }), false);
  assert.equal(shouldShowInstallPrompt({ ...base, completedGames: 0 }), false);
  assert.equal(shouldShowInstallPrompt({ ...base, protectedLanding: true }), false);
  assert.equal(shouldShowInstallPrompt({ ...base, installedThisSession: true }), false);
  assert.equal(shouldShowInstallPrompt({ ...base, dismissedAt: base.now - 29 * 86400000 }), false);
  assert.equal(shouldShowInstallPrompt({ ...base, dismissedAt: base.now - 31 * 86400000 }), true);
  assert.equal(isDismissedRecently(base.now + 999999, base.now, PWA_INSTALL_DISMISS_MS), true);

  assert.equal(isProtectedInviteLanding({ search: '?room=ABCD', pathname: '/' }), true);
  assert.equal(isProtectedInviteLanding({ search: '?c=ABCD', pathname: '/' }), true);
  assert.equal(isProtectedInviteLanding({ search: '?arena=0', pathname: '/' }), true);
  assert.equal(isProtectedInviteLanding({ search: '', pathname: '/j/xyz' }), true);
  assert.equal(isProtectedInviteLanding({ search: '?lang=de', pathname: '/games/sudoku/' }), false);

  assert.equal(isStandaloneMode({ navigator: { standalone: true } }), true);
  assert.equal(isStandaloneMode({ matchMedia: () => ({ matches: true }), navigator: {} }), true);
  assert.equal(isStandaloneMode({ matchMedia: () => ({ matches: false }), navigator: {} }), false);
});

test('T9 N 文案区分 beforeinstallprompt 两路与 iOS 提示且无 emoji', () => {
  assert.equal(PWA_INSTALL_DISMISS_KEY, 'arena-pwa-install-dismissed-at');
  assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' }), true);
  for (const lang of ['en', 'zh', 'ja', 'es', 'fr', 'de']) {
    const p = getInstallNudgeCopy(lang, true, false);
    const h = getInstallNudgeCopy(lang, false, false);
    const ios = getInstallNudgeCopy(lang, false, true);
    assert.ok(p.message && h.message && ios.message && p.actionLabel && p.closeLabel);
    assert.notEqual(p.message, h.message);
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(p.message + h.message + ios.message));
  }
  assert.equal(getCapabilityStrings('de').haptics.length > 3, true);
});

test('T9 N 热修契约：syncTexts 幂等写入且 Observer 忽略横幅内部 mutation', () => {
  const src = fs.readFileSync(path.resolve('src/games/_shared/pwa-install-nudge.ts'), 'utf8');
  assert.ok(src.includes('if (msgEl.textContent !== copy.message) msgEl.textContent = copy.message;'));
  assert.ok(src.includes('b.contains(r.target)'));
});

test('T9 N 行为回归：不调 handle.refresh，真实 DOM 结算变化经 Observer 自动挂载横幅且幂等', async () => {
  let hostVisible = false;
  const observers = new Set();
  class FakeMO {
    constructor(cb) { this.cb = cb; this.targets = []; observers.add(this); }
    observe(t) { this.targets.push(t); }
    disconnect() { observers.delete(this); }
  }
  function notify(target) {
    for (const mo of Array.from(observers)) {
      if (mo.targets.some(t => t === target || t.contains(target))) {
        mo.cb([{ type: 'childList', target }], mo);
      }
    }
  }
  function makeEl(tag) {
    const el = {
      tagName: tag.toUpperCase(), nodeType: 1, children: [], parentNode: null, parentElement: null,
      attrs: {}, style: {}, hidden: false, isConnected: true,
      _cls: '', _txt: '',
      get className() { return this._cls; }, set className(v) { this._cls = String(v); notify(this); },
      get textContent() { return this._txt; }, set textContent(v) { this._txt = String(v); notify(this); },
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this._cls = String(v); notify(this); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : (k === 'aria-label' ? (this.attrs[k] ?? null) : null); },
      addEventListener() {}, removeEventListener() {},
      appendChild(c) { c.parentNode = el; c.parentElement = el; el.children.push(c); notify(el); return c; },
      append(...cs) { cs.forEach(c => el.appendChild(c)); },
      removeChild(c) { el.children = el.children.filter(x => x !== c); c.parentNode = null; notify(el); return c; },
      contains(node) { if (node === el) return true; return el.children.some(c => c.contains(node)); },
      querySelectorAll(sel) {
        const out = [];
        const match = (n) => sel.startsWith('[') && sel.endsWith(']') ? (sel.slice(1,-1) in n.attrs) : (sel.startsWith('.') ? n._cls.split(/\s+/).includes(sel.slice(1)) : n.tagName === sel.toUpperCase());
        const walk = (n) => { n.children.forEach(c => { if (match(c)) out.push(c); walk(c); }); };
        walk(el); return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      click() {},
    };
    return el;
  }
  const doc = {
    documentElement: Object.assign(makeEl('html'), { getAttribute: (k) => (k === 'lang' ? 'en' : null) }),
    head: makeEl('head'), body: makeEl('body'),
    createElement: (tag) => makeEl(tag), createElementNS: (_ns, tag) => makeEl(tag),
    querySelector: (sel) => sel.includes('data-pwa-install-style') ? doc.head.querySelector('style') : null,
  };
  const store = new Map();
  const win = {
    document: doc, location: { search: '', pathname: '/games/sudoku/' }, localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    navigator: { userAgent: 'node-test', vibrate: undefined },
    matchMedia: () => ({ matches: false }), MutationObserver: FakeMO,
    addEventListener() {}, removeEventListener() {},
  };
  const card = makeEl('div'); doc.body.appendChild(card);
  const resolveHost = () => hostVisible ? { container: card, appendTarget: card } : null;
  const handle = initPwaInstallNudge({ win, doc, resolveHost });
  await new Promise(r => setTimeout(r, 10));
  assert.equal(handle.isShown(), false, '0 局时不显示');

  // 真实结算出现：只改 DOM，不调用 handle.refresh()
  hostVisible = true;
  const verdict = makeEl('div'); verdict.className = 's9-verdict'; card.appendChild(verdict);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(handle.isShown(), true, 'Observer 自动路径应使 completedGames>=1 并挂载横幅');
  assert.equal(card.querySelectorAll('[data-pwa-install-nudge]').length, 1);

  // 横幅内自身 mutation 统计
  const banner = card.querySelectorAll('[data-pwa-install-nudge]')[0];
  let internalMut = 0;
  const probe = new FakeMO((rs) => { internalMut += rs.filter(r => banner === r.target || banner.contains(r.target)).length; });
  probe.observe(banner);
  for (let i = 0; i < 30; i++) handle.refresh();
  await new Promise(r => setTimeout(r, 30));
  assert.equal(internalMut, 0, '横幅自身 mutation 为 0');
  handle.destroy();
  assert.equal(handle.isShown(), false);
});
