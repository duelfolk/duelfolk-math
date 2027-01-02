import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { playgroundHtmlTransform } from '../scripts/playground-html.ts';
import { onRequest } from '../functions/index.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('Math /zh/ source is registered as MPA entry and English canonical/hreflang reciprocal', () => {
  const vc = readFileSync(resolve(ROOT, 'vite.config.ts'), 'utf8');
  assert.ok(vc.includes("'zh-home': resolve(here, 'zh/index.html')"));
  const en = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
  assert.ok(en.includes('<link rel="canonical" href="https://math.duelfolk.com/" />'));
  assert.ok(en.includes('<link rel="alternate" hreflang="zh-CN" href="https://math.duelfolk.com/zh/" />'));
  const sm = readFileSync(resolve(ROOT, 'public/sitemap.xml'), 'utf8');
  assert.ok(sm.includes('<loc>https://math.duelfolk.com/zh/</loc>'));
});

test('Math /zh/ pre-renders Chinese Playground home with canonical, hreflang, no MathDuel, only 5 games', () => {
  const src = readFileSync(resolve(ROOT, 'zh/index.html'), 'utf8');
  const html = playgroundHtmlTransform(src, '/zh/index.html', { bundle: {} });
  assert.ok(html.includes('<html lang="zh-CN" data-site="numeriduel"'));
  assert.ok(html.includes('<link rel="canonical" href="https://math.duelfolk.com/zh/" />'));
  assert.ok(html.includes('<meta property="og:url" content="https://math.duelfolk.com/zh/" />'));
  assert.ok(html.includes('hreflang="en" href="https://math.duelfolk.com/"'));
  assert.ok(html.includes('hreflang="zh-CN" href="https://math.duelfolk.com/zh/"'));
  assert.ok(html.includes('数字与逻辑，'));
  assert.ok(html.includes('越玩越上头。'));
  assert.ok(html.includes('五种方式锻炼脑力'));
  assert.ok(html.includes('24 点'));
  assert.ok(html.includes('placeholder="搜索数学游戏…'));
  assert.ok(html.includes('href="/games/sudoku/lobby/?lang=zh"'));
  assert.ok(html.includes('href="/games/24-game/lobby/?lang=zh"'));
  assert.ok(html.includes('href="/zh/"'));
  assert.ok(html.includes('skipUrl:true'));
  assert.ok(html.includes('/css/playground-portal.css'));
  assert.ok(html.includes('/js/playground-shell.js'));
  assert.ok(!html.includes('/src/main.ts'));
  assert.ok(!/MathDuel/i.test(html.replace(/<[^>]*>/g, '')));
  assert.ok(!html.includes('killer-sudoku'));
  for (const s of ['24-game', 'sudoku', 'sudoku-6x6', 'sudoku-4x4', 'equation-pyramid']) {
    assert.ok(html.includes('/games/' + s + '/'));
  }
});

test('Math root 301 functions middleware semantics unchanged', () => {
  const next = () => new Response('static', { status: 200 });
  const r1 = onRequest({ request: new Request('https://math.duelfolk.com/'), next });
  assert.equal(r1.status, 301);
  assert.equal(r1.headers.get('Location'), 'https://duelfolk.com/math/');
  assert.equal(r1.headers.get('Cache-Control'), 'public, max-age=300');

  const r2 = onRequest({ request: new Request('https://math.duelfolk.com/?lang=zh'), next });
  assert.equal(r2.status, 301);
  assert.equal(r2.headers.get('Location'), 'https://duelfolk.com/zh/math/');
  assert.equal(r2.headers.get('Cache-Control'), 'public, max-age=300');
});

test('Playground cross-category labels are localized via playground-shell DICT (6 langs)', () => {
  const shell = fs.readFileSync('public/js/playground-shell.js', 'utf8');
  for (const key of ['cat_board', 'cat_math', 'cat_memory', 'cat_quiz']) {
    const count = shell.split(key + ':').length - 1;
    assert.ok(count >= 6, `${key} should be defined for all 6 languages, got ${count}`);
  }
});

test('Playground lobby cards keep native anchor navigation (no preventDefault) and cache-busted shell version', async () => {
  const { readFileSync } = await import('node:fs');
  const { strict: assert } = await import('node:assert');
  const shell = readFileSync('public/js/playground-shell.js', 'utf8');
  const ts = readFileSync('scripts/playground-html.ts', 'utf8');
  const fn = (shell.match(/function initLobbyCards\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  assert.ok(fn.includes("addEventListener('click'"), 'lobby card click handler exists');
  assert.ok(!fn.includes('preventDefault'), 'lobby card click must not preventDefault native navigation');
  assert.ok(ts.includes('/js/playground-shell.js?v=2'), 'TS generator references bumped /js/playground-shell.js?v=2');
  assert.ok(!ts.includes('from the bar below'), 'stale launch-from-bar copy removed from TS');
  assert.ok(!shell.includes('from the bar below'), 'stale launch-from-bar copy removed from shell DICT');
});
