import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const GAMES = [
  { dir: 'sudoku', html: 'games/sudoku/index.html', ts: 'src/games/sudoku/index.ts', css: './sudoku.css' },
  { dir: 'sudoku-6x6', html: 'games/sudoku-6x6/index.html', ts: 'src/games/sudoku-6x6/index.ts', css: './s6.css' },
  { dir: 'sudoku-4x4', html: 'games/sudoku-4x4/index.html', ts: 'src/games/sudoku-4x4/index.ts', css: './s4.css' },
];

const css = read('src/games/_shared/sudoku-readability.css');

test('E2-12: 三盘退格键改线性 SVG + erase-lbl，去掉按钮自身 data-i18n 防 textContent 覆盖 SVG', () => {
  for (const g of GAMES) {
    const html = read(g.html);
    assert.ok(!html.includes('data-i18n="mg.shared_eraser">'), `${g.dir} button must not carry data-i18n`);
    assert.ok(html.includes('data-act="erase" data-i18n-aria-label="mg.shared_eraser"'), `${g.dir} erase aria i18n`);
    assert.ok(html.includes('<span class="erase-lbl">Erase</span>'), `${g.dir} erase-lbl span`);
    const eraseTag = html.match(/<button class="pk erase"[\s\S]*?<\/button>/)?.[0] || '';
    assert.ok(eraseTag.includes('<svg') && eraseTag.includes('stroke="currentColor"'), `${g.dir} inline svg`);
    assert.ok(!eraseTag.includes('⌫'), `${g.dir} static erase has no ⌫`);
  }
});

test('E2-12: #newBtn 保留原 id 与 mg.shared_new_grid 文案键并内联 SVG 刷新图标', () => {
  for (const g of GAMES) {
    const html = read(g.html);
    const btn = html.match(/<button class="btn ghost" id="newBtn"[\s\S]*?<\/button>/)?.[0] || '';
    assert.ok(btn, `${g.dir} newBtn exists`);
    assert.ok(!btn.includes('id="newBtn" data-i18n='), `${g.dir} newBtn button text not bound directly`);
    assert.ok(btn.includes('<span data-i18n="mg.shared_new_grid">New Grid</span>'), `${g.dir} inner span i18n`);
    assert.ok(btn.includes('<svg') && !btn.includes('↻'), `${g.dir} refresh svg, no ↻ char`);
    assert.ok(!html.includes('✨') && !html.includes('💡'), `${g.dir} no ✨/💡 in static fallback`);
  }
});

test('E2-12: 共享 CSS 锁定三盘工具键 44px、候选角标 CSS 11px 右上角与非上标样式', () => {
  assert.ok(css.includes('min-height: 44px !important;'), 'tools min-height 44px !important');
  assert.ok(css.includes('height: 44px !important;'), 'tools height 44px !important');
  assert.ok(css.includes('font-size: 11px !important;'), 'pk-left 11px !important');
  assert.ok(css.includes('top: 5px !important;') && css.includes('bottom: auto !important;'), 'pk-left top-right');
  assert.ok(css.includes('.pk .pk-left'), 'pk-left selector');
  for (const g of GAMES) {
    const ts = read(g.ts);
    assert.ok(ts.includes("import '../_shared/sudoku-readability.css';"), `${g.ts} css imported`);
    assert.ok(ts.indexOf("import '../_shared/sudoku-readability.css';") > ts.indexOf(`import '${g.css}';`), `${g.ts} css order after own css`);
    assert.ok(ts.includes('syncSudokuToolLabels();'), `${g.ts} calls syncSudokuToolLabels`);
  }
});

test('E2-12: cleanEraserLabel / sudokuEraseLabel 行为（去 ⌫、保多语空格、字典未就绪不闪裸 key）', async () => {
  const dict = {
    zh: '⌫ 擦除',
    en: '⌫ Erase',
    ja: '⌫ 消去',
    es: '⌫ Borrar',
    fr: '⌫ Effacer',
    de: '⌫ Löschen',
  };
  let lang = 'zh';
  globalThis.window = { i18n: { t: (k) => (k === 'mg.shared_eraser' ? dict[lang] : k) } };
  const mod = await import('../src/games/_shared/sudoku-readability.ts');
  assert.equal(mod.cleanEraserLabel('⌫ 擦除'), '擦除');
  assert.equal(mod.cleanEraserLabel('⌫  Borrar '), 'Borrar');
  assert.equal(mod.cleanEraserLabel(null), '');
  for (const l of Object.keys(dict)) {
    lang = l;
    const v = mod.sudokuEraseLabel();
    assert.ok(!v.includes('⌫') && v.length >= 2, `${l} clean label: ${v}`);
  }
  // 字典未就绪时 i18nT 返回裸 key → 用回退文案而非裸 key
  globalThis.window = { i18n: { t: (k) => k } };
  assert.equal(mod.sudokuEraseLabel('Erase'), 'Erase');
  delete globalThis.window;
});
