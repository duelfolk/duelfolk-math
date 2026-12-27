import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const NON24 = ['sudoku', 'sudoku-4x4', 'sudoku-6x6', 'equation-pyramid'];
const SHARED_DIR = path.join(ROOT, 'src/games/_shared');
const G24_DIR = path.join(ROOT, 'src/games/24-game');

function read(p) { return fs.readFileSync(p, 'utf8'); }
function stripCssComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }
function walkFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(fp, out);
    else out.push(fp);
  }
  return out;
}
// Top-level selector presence check on plain CSS (handles @media nesting)
function listSelectors(css) {
  const clean = stripCssComments(css);
  const sels = [];
  const re = /([^{}]+)\{/g; let m;
  while ((m = re.exec(clean))) {
    const raw = m[1].trim().replace(/\s+/g, ' ');
    if (raw.startsWith('@') || /^\d+%$/.test(raw) || raw === 'from' || raw === 'to') continue;
    sels.push(raw);
  }
  return sels;
}
function hasClassSelector(sels, cls) {
  const needle = cls.replace('.', '\\.');
  const re = new RegExp(`(?:^|[\\s,>+~])${needle}(?![\\w-])`);
  return sels.some(s => re.test(s));
}

const CHAR_24_ONLY = ['.cards', '.op-btn', '.race-row', '.comp-timer', '.expr-stage', '.formula', '.join-code', '.room-code-box'];

test('E4-01 四个非 24 游戏目录不再 import 任何 ../24-game/ 下的 CSS（含 lobby.ts）', () => {
  for (const g of NON24) {
    const dir = path.join(ROOT, 'src/games', g);
    for (const f of walkFiles(dir)) {
      if (!/\.(ts|tsx|js|mjs|css)$/.test(f)) continue;
      const src = read(f);
      const impLines = src.split('\n').filter(l => /^\s*import\s/.test(l) || /from\s+['"]/.test(l));
      for (const l of impLines) {
        assert.ok(!/24-game\//.test(l) && !l.includes('/24-game') || !l.includes('.css'), `${g} still imports 24-game css: ${l}`);
        assert.ok(!/['"][^'"]*24-game\/[^'"]*\.css['"]/.test(l), `${g} css import from 24-game: ${l}`);
      }
    }
  }
});

test('E4-01 共享样式文件存在于 _shared 且不含 24 独有特征选择器', () => {
  const stage = read(path.join(SHARED_DIR, 'game-shell-stage.css'));
  const skin = read(path.join(SHARED_DIR, 'arena-skin.css'));
  const lobby = read(path.join(SHARED_DIR, 'game-lobby.css'));
  const stageSels = listSelectors(stage);
  for (const cls of CHAR_24_ONLY) {
    assert.ok(!hasClassSelector(stageSels, cls), `game-shell-stage.css unexpectedly contains 24-only selector ${cls}`);
  }
  // Token remaps live in shared arena-skin
  assert.ok(skin.includes('--a-ink') && skin.includes('body.arena.skin-paper'), 'arena-skin.css must carry --a-* token skins');
  assert.ok(lobby.includes('.home-v2'), 'game-lobby.css must carry shared .home-v2 lobby styles');
});

test('E4-01 五个游戏入口显式 import 共享 CSS + 私有 CSS 且相对顺序与原来一致', () => {
  for (const g of ['24-game', ...NON24]) {
    const idx = read(path.join(G24_DIR, '..', g, 'index.ts'));
    const iShell = idx.indexOf('game-shell.css');
    const iStage = idx.indexOf('_shared/game-shell-stage.css');
    assert.ok(iShell >= 0 && iStage > iShell, `${g}/index.ts must import shared stage css after game-shell.css`);
    if (g === '24-game') {
      const iPriv = idx.indexOf("import './styles.css';");
      assert.ok(iPriv > iStage, '24-game must import private styles.css after shared stage css');
      const iSkin = idx.indexOf('_shared/arena-skin.css');
      const iArena = idx.indexOf("import './arena.css';");
      assert.ok(iSkin > iPriv && iArena > iSkin, '24-game arena skin order broken');
    } else {
      const iSkin = idx.indexOf('_shared/arena-skin.css');
      assert.ok(iSkin > iStage, `${g}/index.ts must import arena-skin after stage css`);
      assert.ok(!idx.includes('../24-game/'), `${g}/index.ts still references ../24-game/`);
    }
  }
  for (const g of NON24) {
    const lob = read(path.join(G24_DIR, '..', g, 'lobby.ts'));
    const iA = lob.indexOf('_shared/arena-skin.css');
    const iH = lob.indexOf('home-redesign.css');
    const iL = lob.indexOf('_shared/game-lobby.css');
    assert.ok(iA >= 0 && iH > iA && iL > iH, `${g}/lobby.ts shared import order broken`);
    const iOwn = lob.indexOf("import './lobby.css';");
    assert.ok(iOwn > iL, `${g}/lobby.ts must import own lobby.css after shared game-lobby.css`);
  }
  const lob24 = read(path.join(G24_DIR, 'lobby.ts'));
  assert.ok(lob24.indexOf('_shared/game-lobby.css') > -1 && lob24.indexOf('_shared/game-lobby.css') < lob24.indexOf("import './lobby.css';"), '24-game/lobby.ts order');
});

test('E4-01 24 点私有文件完整保留牌面/运算键盘/竞赛专属样式（未被误删）', () => {
  const restStyles = listSelectors(read(path.join(G24_DIR, 'styles.css')));
  for (const cls of ['.cards', '.card', '.op-btn', '.pad', '.formula', '.race-row', '.expr-stage', '.lobby-card', '.join-code', '.room-code-box']) {
    assert.ok(hasClassSelector(restStyles, cls), `24-game/styles.css must still define ${cls}`);
  }
});

test('E4-01 若 dist 已构建，非 24 页面加载的 CSS chunk 不含 5 个 24 特征选择器', (t) => {
  const assetsDir = path.join(ROOT, 'dist/assets');
  if (!fs.existsSync(assetsDir)) { t.skip('dist not built yet'); return; }
  const linked = new Set();
  for (const g of NON24) {
    for (const sub of ['index.html', 'lobby/index.html']) {
      const htmlPath = path.join(ROOT, 'dist/games', g, sub);
      if (!fs.existsSync(htmlPath)) continue;
      const html = read(htmlPath);
      for (const m of html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)) linked.add(m[1].replace('/assets/', ''));
    }
  }
  assert.ok(linked.size >= 4, 'expected non-24 css chunks discovered');
  const sample5 = ['.race-row', '.comp-timer', '.expr-stage', '.lobby-card', '.join-code'];
  for (const asset of linked) {
    const css = stripCssComments(read(path.join(assetsDir, asset)));
    const sels = listSelectors(css);
    for (const cls of sample5) {
      assert.ok(!hasClassSelector(sels, cls), `non-24 linked css chunk ${asset} contains 24-only selector ${cls}`);
    }
  }
  // E4-01 CSS link order: shared chunks must precede 24-game private chunks (no cascade inversion)
  const lobHtml = read(path.join(ROOT, 'dist/games/24-game/lobby/index.html'));
  const lobLinks = [...lobHtml.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map(m => m[1]);
  const iGameLobby = lobLinks.findIndex(h => /\/game-lobby-/.test(h));
  const iPriv24Lobby = lobLinks.findIndex(h => /\/24-game-lobby-/.test(h));
  assert.ok(iGameLobby >= 0 && iPriv24Lobby >= 0 && iGameLobby < iPriv24Lobby, `game-lobby link must precede 24-game-lobby: ${JSON.stringify(lobLinks)}`);
});
