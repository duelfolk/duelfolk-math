/**
 * P1-3 多语言 · 新增键全集（6 语言）
 * ----------------------------------------------------------------
 * 来源：scan-html-i18n.mjs 的 HTML 扫描 + scan-hardcoded-i18n.mjs 的 TS 扫描
 *       + CDP 真机验收（切 zh/ja/es/fr/de 后残留的英文与原始 key 泄漏）。
 * 每条都对应一个真实可见的英文出口，键缺失时页面直接显示原始 key。
 *
 * 🔴 本文件是 public/i18n/*.json 相对 git HEAD 的**完整增量**
 *    （2026-10-15 用 scripts/_regen-additions.mjs 从 git 重建生成）。
 *    历史教训：新增键分散在「ADDITIONS + 若干临时脚本」两条路里写入，
 *    导致从干净基线无法重放词典。现在改为一处生成、一处应用。
 *
 * 用法：node scripts/i18n-apply-additions.mjs [--dry]
 *       —— 幂等；已存在的键会跳过。
 */

export const ADDITIONS = {
  // 6 条
  en: {
    meta: {
      meta_page_title_24: '24 · Card Table — Make 24 Multiplayer Race | NumeriDuel',
      meta_page_title_ep: 'Equation Pyramid · Hit the Target | NumeriDuel',
      meta_page_title_s9: 'Sudoku 9×9 — Fill the Grid First | NumeriDuel',
      meta_page_title_s4: 'Sudoku 4×4 — First Grid for Little Solvers | NumeriDuel',
      meta_page_title_s6: 'Sudoku 6×6 — Fill the Grid First | NumeriDuel',
    },
    mp: {
      ws_mobile_print_hint: 'System print opened on mobile — save as PDF via print dialog',
    },
  },
  // 6 条
  zh: {
    meta: {
      meta_page_title_24: '24 点 · 卡桌对决 | NumeriDuel',
      meta_page_title_ep: '等式金字塔 · 击中目标 | NumeriDuel',
      meta_page_title_s9: '数独 9×9 — 最快填完 | NumeriDuel',
      meta_page_title_s4: '数独 4×4 — 入门首选 | NumeriDuel',
      meta_page_title_s6: '数独 6×6 — 最快填完 | NumeriDuel',
    },
    mp: {
      ws_mobile_print_hint: '移动端已调起系统打印，可保存为 PDF',
    },
  },
  // 6 条
  ja: {
    meta: {
      meta_page_title_24: '24 · カードテーブル | NumeriDuel',
      meta_page_title_ep: '方程式ピラミッド | NumeriDuel',
      meta_page_title_s9: '数独 9×9 | NumeriDuel',
      meta_page_title_s4: '数独 4×4 — 入門 | NumeriDuel',
      meta_page_title_s6: '数独 6×6 | NumeriDuel',
    },
    mp: {
      ws_mobile_print_hint: 'モバイルではシステム印刷を開きました。印刷ダイアログから PDF 保存できます',
    },
  },
  // 6 条
  es: {
    meta: {
      meta_page_title_24: '24 · Mesa de Cartas | NumeriDuel',
      meta_page_title_ep: 'Pirámide de Ecuaciones | NumeriDuel',
      meta_page_title_s9: 'Sudoku 9×9 — Completa la cuadrícula | NumeriDuel',
      meta_page_title_s4: 'Sudoku 4×4 — Primer paso | NumeriDuel',
      meta_page_title_s6: 'Sudoku 6×6 — Completa la cuadrícula | NumeriDuel',
    },
    mp: {
      ws_mobile_print_hint: 'Se abrió la impresión del sistema en el móvil. Guarda como PDF desde el diálogo',
    },
  },
  // 6 条
  fr: {
    meta: {
      meta_page_title_24: '24 · Table de Cartes | NumeriDuel',
      meta_page_title_ep: 'Pyramide d\'Équations | NumeriDuel',
      meta_page_title_s9: 'Sudoku 9×9 | NumeriDuel',
      meta_page_title_s4: 'Sudoku 4×4 — Pour débuter | NumeriDuel',
      meta_page_title_s6: 'Sudoku 6×6 | NumeriDuel',
    },
    mp: {
      ws_mobile_print_hint: 'Impression système ouverte sur mobile — enregistrez en PDF via la boîte de dialogue',
    },
  },
  // 6 条
  de: {
    meta: {
      meta_page_title_24: '24 · Kartentisch | NumeriDuel',
      meta_page_title_ep: 'Gleichungs-Pyramide | NumeriDuel',
      meta_page_title_s9: 'Sudoku 9×9 | NumeriDuel',
      meta_page_title_s4: 'Sudoku 4×4 — Für Einsteiger | NumeriDuel',
      meta_page_title_s6: 'Sudoku 6×6 | NumeriDuel',
    },
    mp: {
      ws_mobile_print_hint: 'Systemdruck auf dem Mobilgerät geöffnet – PDF über den Dialog speichern',
    },
  },
};
