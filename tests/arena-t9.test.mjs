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
