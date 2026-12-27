#!/usr/bin/env node
/**
 * E1-04：chrome（按钮/导航）词条纯净度门禁。
 * chrome 词条一律纯文本，禁止 emoji、异体图形字符、HTML <span 标签。
 * 非 chrome 白名单（不在本清单、允许保留 emoji）：
 *   - 庆祝/结果反馈：status.win_emoji（BD/ND）、battle.you_win（MD，src/train/ai.ts 与 online.ts 在用）
 *   - 社交/分享/聊天表情：common.share_*、chat.emoji 类词条
 * 本清单为固化的显式 chrome 键集合（来自 <button data-i18n>、<button data-i18n-aria-label>、本站 nav.* 与对局 CTA）。
 * ND 跨站棋类导航键仅被死代码 legacy/shared/site-header.js 引用，active 业务代码 0 引用
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LANGS = ['zh', 'en', 'ja', 'es', 'fr', 'de'];
export const CHROME_KEYS = [
  "common.sound_on",
  "difficulty.easy",
  "difficulty.hard",
  "difficulty.standard",
  "mg.shared_back",
  "mg.shared_cancel",
  "mg.shared_clear",
  "mg.shared_close",
  "mg.shared_copy",
  "mg.shared_copy_invite",
  "mg.shared_create_competition",
  "mg.shared_create_own_room",
  "mg.shared_enter_competition",
  "mg.shared_eraser",
  "mg.shared_have_code_join",
  "mg.shared_hint",
  "mg.shared_join_competition",
  "mg.shared_join_room",
  "mg.shared_keep_playing",
  "mg.shared_leave",
  "mg.shared_new_deal",
  "mg.shared_new_grid",
  "mg.shared_save_image",
  "mg.shared_share_wechat",
  "mg.shared_show_answer",
  "mg.shared_start_competition_2",
  "mg.shared_tab_competition",
  "mg.shared_tab_daily",
  "mg.shared_tab_daily_challenge",
  "mg.shared_tab_practice",
  "mg.shared_tab_solo",
  "mg.shared_tab_timed",
  "mg.shared_tab_timed_practice",
  "mg.shared_undo",
  "ml.mt_s6_daily",
  "ml.mt_sd_daily",
  "ml.room_join",
  "mp.collapse_nav",
  "mp.collapse_sidebar",
  "mp.mp_daily_rank_24g",
  "mp.mp_daily_rank_elo",
  "mp.mp_daily_rank_pyr",
  "mp.mp_daily_rank_s6",
  "mp.mp_daily_rank_s9",
  "mp.mp_tour_daily",
  "mp.mp_tour_monthly",
  "mp.mp_tour_rolling30",
  "mp.mp_tour_weekly",
  "mp.mp_ws_btn_new",
  "mp.open_nav",
  "mp.toggle_theme",
  "nav.about",
  "nav.bottom_nav",
  "nav.contact",
  "nav.game_24",
  "nav.game_equation_pyramid",
  "nav.game_sudoku",
  "nav.games",
  "nav.home",
  "nav.main_navigation",
  "nav.privacy",
  "nav.rank",
  "nav.register",
  "nav.stats",
  "nav.terms",
  "sudoku.btn_hint"
];
export const REMOVED_KEYS = ["nav.g_title","nav.ttt","nav.gomoku","nav.connect4","nav.othello","nav.chess","nav.checkers"];
export const CELEBRATION_KEY = "status.win_emoji";
export const BAD_CHROME_RE = /\p{Extended_Pictographic}|[\u{1F000}-\u{1FAFF}]|[\u{25A0}-\u{25FF}\u{2600}-\u{27BF}\u{2660}-\u{266F}\u{2B00}-\u{2BFF}]|<span/iu;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'legacy', 'vendor', 'i18n']);

function getPath(obj, dotted) {
  let cur = obj;
  for (const part of dotted.split('.')) {
    if (!cur || typeof cur !== 'object' || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

function walkCodeFiles(root, out = []) {
  for (const name of fs.readdirSync(root)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = path.join(root, name);
    if (fs.statSync(p).isDirectory()) { if (name !== 'tests') walkCodeFiles(p, out); }
    else if (name !== 'check-i18n-chrome.mjs' && /\.(ts|js|mjs|cjs|html)$/.test(name) && !p.includes('/public/i18n/')) out.push(p);
  }
  return out;
}

export function runChromeCheck(rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const dicts = {};
  for (const l of LANGS) dicts[l] = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/i18n', l + '.json'), 'utf8'));
  const errors = [];

  for (const key of CHROME_KEYS) {
    for (const l of LANGS) {
      const v = getPath(dicts[l], key);
      if (typeof v !== 'string' || !v.trim()) {
        errors.push(key + ' [' + l + '] 缺失或非字符串: ' + JSON.stringify(v));
      } else if (BAD_CHROME_RE.test(v)) {
        errors.push(key + ' [' + l + '] 含 emoji/异体图形字符/HTML: ' + JSON.stringify(v));
      }
    }
  }

  for (const key of REMOVED_KEYS) {
    for (const l of LANGS) {
      if (getPath(dicts[l], key) !== undefined) errors.push('已删除键仍存在: ' + key + ' [' + l + ']');
    }
  }

  // 全仓（排除 legacy/vendor/i18n 目录与构建产物）业务代码引用检查：被删导航键引用必须为 0
  for (const file of walkCodeFiles(rootDir)) {
    const txt = fs.readFileSync(file, 'utf8');
    for (const key of REMOVED_KEYS) {
      if (txt.includes(key)) errors.push('已删导航键在业务代码仍有引用: ' + key + ' -> ' + path.relative(rootDir, file));
    }
  }

  // 庆祝/社交词条白名单：必须保留且仍含表情符号，不被 chrome 清洗误删
  const zhCeleb = getPath(dicts.zh, CELEBRATION_KEY);
  if (typeof zhCeleb !== 'string' || !EMOJI_RE.test(zhCeleb)) {
    errors.push('庆祝词条被误删或丢失 emoji: ' + CELEBRATION_KEY + ' = ' + JSON.stringify(zhCeleb));
  }
  if (dicts.zh.mg && typeof dicts.zh.mg.shared_clear === 'string') {
    const want = { zh: '清除', en: 'Clear', ja: 'クリア', es: 'Borrar', fr: 'Effacer', de: 'Löschen' };
    for (const l of LANGS) {
      if (dicts[l].mg?.shared_clear !== want[l]) errors.push('mg.shared_clear [' + l + '] 期望 ' + want[l] + ' 实际 ' + dicts[l].mg?.shared_clear);
    }
  }

  return { ok: errors.length === 0, errors, count: CHROME_KEYS.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const r = runChromeCheck();
  if (!r.ok) {
    console.error('[check-i18n-chrome] FAILED (' + r.errors.length + '):');
    for (const e of r.errors.slice(0, 50)) console.error('  - ' + e);
    process.exitCode = 1;
  } else {
    console.log('[check-i18n-chrome] OK: ' + r.count + ' chrome keys x 6 locales = 0 emoji/pictographic/<span; removed keys 0 refs; celebration ' + CELEBRATION_KEY + ' intact.');
  }
}
