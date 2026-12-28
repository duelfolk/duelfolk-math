/**
 * E2-13：ND /daily/ 深色挑战专题视觉契约（static 层）
 * - .daily-arena 作用域深色舞台，原有链接 href / streak key / 选择器 / 红线 meta 不变
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('E2-13 /daily/ 主容器带 daily-arena class，保留全部原有 href 与红线 meta', () => {
  const html = read('daily/index.html');
  assert.ok(html.includes('<body class="dhub daily-arena">'), 'body 需带 daily-arena');
  assert.ok(html.includes('<meta name="theme-color" content="#F4F5F9" />'), '静态 theme-color #F4F5F9 不变');
  assert.ok(html.includes('dictVersion:74'), 'dictVersion:74 已同步');
  for (const href of [
    'href="/"',
    'href="/games/24-game/lobby/"',
    'href="/me/"',
    'href="/worksheets/"',
    'href="/privacy/"',
  ]) assert.ok(html.includes(href), `原有链接缺失: ${href}`);
  for (const id of ['streak', 'streakN', 'dateLine', 'dailyResetLabel', 'dailyResetClock', 'heroSub', 'ring', 'ringTxt', 'cards']) {
    assert.ok(html.includes(`id="${id}"`), `原选择器 id 缺失: ${id}`);
  }
});

test('E2-13 daily.ts 深链 href 与 5 款条目顺序不变，里程碑与 SVG 对勾徽章接入', () => {
  const ts = read('src/pages/daily.ts');
  for (const href of [
    '/games/24-game/?mode=daily',
    '/games/sudoku-4x4/?mode=daily',
    '/games/sudoku/?mode=daily',
    '/games/sudoku-6x6/?mode=daily',
    '/games/equation-pyramid/?mode=daily',
  ]) assert.ok(ts.includes(`href: '${href}'`), `深链缺失: ${href}`);
  assert.ok(ts.includes('getDailyStreak()') && ts.includes('getTodaysDones()'), 'streak 读取逻辑保留');
  assert.ok(ts.includes('initTheme();') && ts.includes("from '../theme'"), 'initTheme 保留');
  assert.ok(ts.includes('renderStreakMilestones') && ts.includes('MILESTONE_DAYS'), 'streak 里程碑渲染接入');
  assert.ok(ts.includes('dcard-ok-badge') && ts.includes('data-i18n="ml.dc_done_today"'), '线性对勾 SVG 徽章且不破坏 i18n 节点');
});

test('E2-13 daily.css 作用域深色背景、深色顶栏与里程碑/自由练习样式且 import 顺序不变', () => {
  const css = read('src/pages/daily.css');
  assert.ok(css.includes("@import './brand-tokens.css';") && css.includes("@import './hub-theme.css';"), 'CSS import 顺序保留');
  assert.ok(css.includes('html[data-theme="dark"] body.dhub'), 'theme-switch 所需暗色选择器保留');
  assert.ok(css.includes('body.dhub.daily-arena {') && css.includes('background-color: #0F1324;'), '深色主背景 #0F1324');
  assert.ok(css.includes('body.dhub.daily-arena .dh-top {'), '顶栏作用域覆盖');
  assert.ok(css.includes('.dp-ms-node.reached') && css.includes('.dp-ms-track'), '里程碑节点与进度条样式');
  assert.ok(css.includes('.dp-free-link') && read('daily/index.html').includes('href="/games/24-game/?mode=practice"'), '底部自由练习次级入口');
  assert.ok(css.includes('--ui: var(--font-sans);') && css.includes('--disp: var(--font-display);'), '字体 token 断言保留');
});
