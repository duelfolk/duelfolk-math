// 冷启动 CLS / 语言门禁 behavior 层测试：
//   1. 真实 import scripts/check-cold-start.mjs 的纯函数（不启动浏览器）验证：
//      Chromium 路径解析优先级、CLS 预算与语言一致性/语言混杂/重定向/字典就绪判定。
//   2. 门禁矩阵与 CI / package.json 接线契约：build 后执行、报告上传、零新增依赖。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CLS_MAX,
  COLD_START_PAGES,
  COLD_START_LOCALES,
  resolveChromeBin,
  buildEnOnlyList,
  evaluateColdCase,
} from '../scripts/check-cold-start.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

test('冷启动门禁 Chromium 解析优先级：override > CHROMIUM_PATH > PUPPETEER_EXECUTABLE_PATH > CHROME_BIN > 常见路径', () => {
  const env = {
    CHROMIUM_PATH: '/opt/chromium-from-env',
    PUPPETEER_EXECUTABLE_PATH: '/opt/pptr-chrome',
    CHROME_BIN: '/opt/chrome-bin',
  };
  assert.equal(resolveChromeBin('/custom/chrome', env, () => false), '/custom/chrome');
  assert.equal(resolveChromeBin('', env, () => false), '/opt/chromium-from-env');
  assert.equal(resolveChromeBin('', { PUPPETEER_EXECUTABLE_PATH: '/opt/pptr-chrome', CHROME_BIN: '/opt/chrome-bin' }, () => false), '/opt/pptr-chrome');
  assert.equal(resolveChromeBin('', { CHROME_BIN: '/opt/chrome-bin' }, () => false), '/opt/chrome-bin');
  assert.equal(resolveChromeBin('', {}, (p) => p === '/usr/bin/chromium'), '/usr/bin/chromium');
  assert.equal(resolveChromeBin('', {}, () => false), 'google-chrome');
});

function goodSample(overrides = {}) {
  return {
    ready: true,
    cls: 0.05,
    navLang: 'zh-CN',
    uiLang: 'zh',
    htmlLang: 'zh',
    i18nReady: 'true',
    pathname: '/',
    bad: [],
    rawKeys: [],
    missingKeys: [],
    ...overrides,
  };
}
const HOME_EXPECT = { path: '/', pathOnly: '/', locale: 'zh-CN', lang: 'zh', strictHtmlLang: true };

test('evaluateColdCase：基线健康样本 PASS，CLS 超预算与负阈值自证 FAIL', () => {
  assert.equal(DEFAULT_CLS_MAX, 0.1);
  assert.deepEqual(evaluateColdCase(goodSample(), HOME_EXPECT, { clsMax: 0.1 }), []);
  assert.deepEqual(evaluateColdCase(goodSample({ cls: 0.1 }), HOME_EXPECT, { clsMax: 0.1 }), [], '边界值等于阈值允许通过');

  const over = evaluateColdCase(goodSample({ cls: 0.101 }), HOME_EXPECT, { clsMax: 0.1 });
  assert.ok(over.some((r) => r.startsWith('cls_exceeded:')), 'CLS > 0.1 被拦截: ' + over.join(','));

  const neg = evaluateColdCase(goodSample({ cls: 0 }), HOME_EXPECT, { clsMax: -1 });
  assert.ok(neg.some((r) => r.startsWith('cls_exceeded:')), '--cls-max=-1 时即使 CLS=0 也 FAIL（非空转自证）');
});

test('evaluateColdCase：语言混杂 / 裸 key / 缺键 / html lang / navigator.language / 重定向异常全部被拦截', () => {
  assert.ok(evaluateColdCase(goodSample({ uiLang: 'en' }), HOME_EXPECT).some((r) => r.startsWith('ui_lang_mismatch:')));
  assert.ok(evaluateColdCase(goodSample({ navLang: 'en-US' }), HOME_EXPECT).some((r) => r.startsWith('nav_lang_mismatch:')));
  assert.ok(evaluateColdCase(goodSample({ htmlLang: '' }), HOME_EXPECT).some((r) => r === 'html_lang_empty'));
  assert.ok(evaluateColdCase(goodSample({ htmlLang: 'en' }), HOME_EXPECT).some((r) => r.startsWith('html_lang_mismatch:')));
  assert.ok(evaluateColdCase(goodSample({ i18nReady: null }), HOME_EXPECT).some((r) => r.startsWith('i18n_not_ready:')));
  assert.ok(evaluateColdCase(goodSample({ bad: ['Play Again'] }), HOME_EXPECT).some((r) => r.startsWith('en_mix:')));
  assert.ok(evaluateColdCase(goodSample({ rawKeys: ['mg.shared_undo'] }), HOME_EXPECT).some((r) => r.startsWith('raw_key_leak:')));
  assert.ok(evaluateColdCase(goodSample({ missingKeys: ['mg.mp_rematch_btn'] }), HOME_EXPECT).some((r) => r.startsWith('missing_i18n_key:')));
  assert.ok(evaluateColdCase(goodSample({ ready: false }), HOME_EXPECT).includes('ready_timeout'));

  // 对局 solo 页：?mode=solo 被重定向到大厅路径时判 FAIL；非严格 htmlLang 页允许 design-system 覆盖但 uiLang 仍严格
  const soloExpect = { path: '/games/24-game/?mode=solo', pathOnly: '/games/24-game/', locale: 'zh-CN', lang: 'zh', strictHtmlLang: false };
  assert.ok(evaluateColdCase(goodSample({ pathname: '/games/24-game/lobby/' }), soloExpect).some((r) => r.startsWith('unexpected_redirect:')));
  assert.deepEqual(evaluateColdCase(goodSample({ pathname: '/games/24-game/', htmlLang: 'en', cls: 0.05 }), soloExpect), []);
  assert.notEqual(evaluateColdCase(goodSample({ pathname: '/games/24-game/', htmlLang: 'en', uiLang: 'en' }), soloExpect).length, 0, 'uiLang 漂移仍不允许');
});

test('buildEnOnlyList 仅收集目标语言与英文不同且长度 >=4 的英文串；门禁矩阵覆盖 5 页与 6 语言', () => {
  const list = [...buildEnOnlyList(
    { a: 'Rematch', b: 'OK', nested: { c: 'Both players vote', same: 'Same' } },
    { a: 'Revanche', b: 'OK', nested: { c: 'Beide stimmen ab', same: 'Same' } },
  )];
  assert.ok(list.includes('rematch'));
  assert.ok(list.includes('both players vote'));
  assert.ok(!list.includes('ok'), '短串不入 EN_ONLY');
  assert.ok(!list.includes('same'), '多语言同形词不入 EN_ONLY');

  assert.equal(COLD_START_PAGES.length, 5);
  assert.deepEqual(COLD_START_LOCALES.map((l) => l.lang).sort(), ['de', 'en', 'es', 'fr', 'ja', 'zh']);
  assert.ok(COLD_START_PAGES.some((p) => p.path.includes('?mode=solo')), '包含带 ?mode= 防重定向的对局页');
});

test('CI 与 package.json 接线契约：build 后执行冷启动门禁、上传报告、零新增第三方依赖', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['check:cold-start'], 'node scripts/check-cold-start.mjs');
  assert.deepEqual(Object.keys(pkg.dependencies || {}), ['@tri-sites/design-system'], '不得新增 dependencies');

  const scriptSrc = fs.readFileSync(path.join(ROOT, 'scripts/check-cold-start.mjs'), 'utf8');
  const imports = [...scriptSrc.matchAll(/^import\s+.*from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.ok(imports.length >= 3);
  for (const spec of imports) {
    assert.ok(spec.startsWith('node:') || spec.startsWith('./'), '只允许 Node 内置模块或本地脚本: ' + spec);
  }

  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-gate.yml'), 'utf8');
  const buildIdx = wf.indexOf('run: pnpm build');
  const coldIdx = wf.indexOf('node scripts/check-cold-start.mjs');
  assert.ok(buildIdx > 0 && coldIdx > buildIdx, '冷启动门禁必须在 build 之后执行');
  assert.ok(wf.includes('actions/upload-artifact@v4') && wf.includes('cold-start-report.json'), '报告 JSON 作为 artifact 上传');
});
