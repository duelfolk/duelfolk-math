import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('E2-10：Featured 绑定 /daily/，标题与封面区别于首张 24 点卡，CTA 文案与落地一致', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/home-redesign.ts'), 'utf8');
  const fm = src.match(/<a class="arena-featured-card[^"]*"[^>]*>[\s\S]*?<\/a>/);
  assert.ok(fm, 'Featured 卡存在');
  const feat = fm[0];
  assert.ok(feat.includes('href="/daily/"'), 'Featured href 必须为 /daily/');
  assert.ok(feat.includes('data-i18n="math_home.panel_daily"'), 'Featured 标题使用每日挑战词条');
  assert.ok(feat.includes('data-i18n="math_home.cta_daily"'), 'Featured CTA 使用开始今日挑战词条');
  assert.ok(feat.includes('#cv-daily'), 'Featured 封面使用 cv-daily');
  assert.ok(!feat.includes('href="#cv-24"'), 'Featured 封面不再复用 cv-24');
  assert.ok(src.includes('id="cv-daily"'), 'CV_SYMBOLS 定义了 cv-daily');

  // HOME_CARDS 仍为 5 张且首卡保留原 24 点入口
  const cardsArr = src.match(/const HOME_CARDS: HomeCard\[\] = \[([\s\S]*?)\];/);
  assert.ok(cardsArr);
  assert.equal((cardsArr[1].match(/href:/g) || []).length, 5, 'HOME_CARDS 恰好 5 项');
  assert.ok(cardsArr[1].includes("nameKey: 'nav.game_24'"), '首卡仍是 24 点完整保留入口');

  const zh = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/i18n/zh.json'), 'utf8'));
  assert.equal(zh.math_home.panel_daily, '每日挑战');
  assert.equal(zh.math_home.cta_daily, '开始今日挑战');
  assert.notEqual(zh.math_home.panel_daily, zh.nav.game_24);
});

test('E2-10：桌面 5 列网格、内高光质感、reduced-motion 与 theme-color 契约保留', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/games/_shared/arena-t6-lobby.css'), 'utf8');
  assert.ok(css.includes('repeat(5, minmax(0, 1fr))'), '桌面 5 列等宽');
  assert.ok(css.includes('inset 0 1px 0 rgba(255, 255, 255, .12)'), '内高光描边');
  assert.ok(css.includes('1px solid rgba(255, 255, 255, .12)'), '1px rgba(255,255,255,.12) 边框');
  assert.ok(css.includes('translateY(-2px)'), 'hover translateY(-2px)');
  assert.ok(css.includes('prefers-reduced-motion: reduce'), 'reduced-motion 关闭动画');

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<meta name="theme-color" content="#F4F5F9"'), '静态 theme-color 未改');

  for (const l of ['zh', 'en', 'ja', 'es', 'fr', 'de']) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, `public/i18n/${l}.json`), 'utf8'));
    for (const v of [d.math_home.panel_daily, d.math_home.cta_daily, d.math_home.chip_daily, d.mp.mp_daily_streak_lbl]) {
      assert.ok(typeof v === 'string' && v.length > 0 && !v.includes('<') && !/\p{Extended_Pictographic}/u.test(v), `${l} Featured 词条无 emoji/标签`);
    }
  }
});
