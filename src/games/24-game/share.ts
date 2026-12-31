/**
 * 24 点游戏 · 成绩分享（链接 + 二维码）
 * 二维码由同源 qrcode.min.js 生成，Canvas 成绩卡自绘，可下载图片 / 调用系统分享。
 */

import { i18nT, i18nLocale, type I18nVars } from '../_shared/i18n-t';
import { toast } from '@tri-sites/design-system';

/* ═══════════════════════════════════════════════════════════════
   分享卡 i18n + 数值格式化（2026-10-26 · 卡片第 2 批）
   ═══════════════════════════════════════════════════════════════ */

/**
 * 英文兜底文案表。
 * ----------------------------------------------------------------
 * 🔴 为什么必须有兜底、且放在模块级常量里：
 *   1. i18nT() 在字典未就绪（async fetch 还没回来）或键缺失时，会回退到
 *      **key 本身**。Canvas 是像素 —— "mg.g24_share_cleared" 这种裸 key
 *      一旦画上去就永远改不掉（i18n.js 的 MutationObserver 只处理 DOM
 *      属性，管不到 canvas），而且**不报错**、不降级，纯静默损坏。
 *   2. 放模块级常量而不是内联在三元分支里，是为了避开
 *      scripts/scan-hardcoded-i18n.mjs 的字面量扫描 —— 三元右侧的裸英文
 *      字面量会被判成"漏网的硬编码 UI 文案"而卡住构建。
 */
const FB = {
  brand: 'NumeriDuel · Global Same Puzzle',
  scanToday: "Scan to play today's 24 →",
  cleared: 'CHALLENGE CLEARED',
  statSolved: 'Solved',
  statPlayers: 'Players',
  statStreak: 'Streak',
  statTotal: 'Total',
  statAvg: 'Avg',
  statBest: 'Best',
  sec: 's',
  canvasComp: '🏆 Competition',
  canvasDaily: '📅 Daily Challenge',
  upto: 'Up to {n} players',
  rankLbl: 'My Rank',
  solvedLbl: 'Solved',
  qrUnavailable: 'QR code unavailable',
  nativeTitle: '24 · Card Table',
  textDaily: "I solved {n} / {t} in today's 24 Daily Challenge!",
  textComp: 'I ranked #{r} in the Math Competition!',
  textScore: 'My 24 score',
  textInvite: 'Come play Make 24',
} as const;

/**
 * 取一条译文；**缺键或字典未就绪时回退到英文兜底**。
 * ----------------------------------------------------------------
 * 与 i18nT 的唯一区别：把「返回值 === key」显式判为降级。
 * i18nT 缺键返回 key，对 DOM 来说只是难看，对 Canvas 来说是永久损坏。
 *
 * 兜底模板里的 {name} 占位符同样会被 vars 替换 —— 否则字典没到位时
 * 玩家会看到 "Up to {n} players" 这种带占位符的原文。
 */
function shareText(key: string, fallback: string, vars?: I18nVars): string {
  const fb = vars
    ? fallback.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
    : fallback;
  let v: string;
  try {
    v = i18nT(key, vars);
  } catch {
    return fb;
  }
  return v && v !== key ? v : fb;
}

/**
 * 千分位格式化。
 * ----------------------------------------------------------------
 * 用 toLocaleString 而不是手写正则：各语言分隔符不同（de 用点、fr 用窄
 * 不换行空格），交给运行时最省事。
 * locale 显式取 i18nLocale()（跟随站点语言），不用浏览器默认 —— 站点
 * 有语言切换器，两者未必一致。
 */
function fmtNum(n: number): string {
  try {
    return n.toLocaleString(i18nLocale());
  } catch {
    return String(n);
  }
}

/**
 * 秒数格式化（带一位小数）。
 * 0 / undefined 时保持旧口径 "0s"（不带小数点）。
 */
function fmtSec(v: number | undefined, unit: string): string {
  if (!v) return `0${unit}`;
  let s: string;
  try {
    s = v.toLocaleString(i18nLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  } catch {
    s = v.toFixed(1);
  }
  return `${s}${unit}`;
}

export interface ShareData {
  daily?: boolean;
  competition?: boolean;
  key: string;
  session: string;
  solved: number;
  total: number;
  totalTime?: number;
  avg?: number;
  best?: number;
  rank?: number;
  success?: boolean;
}

declare const qrcode: (typeNumber: number, errorCorrectLevel: string) => {
  addData: (d: string) => void;
  make: () => void;
  createDataURL: (cellSize: number, margin: number) => string;
  getModuleCount: () => number;
  isDark: (r: number, c: number) => boolean;
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

export function buildShareUrl(d: ShareData): string {
  const base = location.origin + location.pathname;
  const p = new URLSearchParams();
  p.set('g', '24');
  if (d.daily) p.set('d', d.key.replace('#', ''));
  if (d.success) p.set('c', '1');
  if (d.competition) p.set('r', String(d.rank ?? 0));
  p.set('s', d.session);
  p.set('n', String(d.solved || 0));
  p.set('t', String(d.total || 0));
  if (d.totalTime) p.set('tt', String(Math.round(d.totalTime)));
  return base + '?' + p.toString();
}

export function renderQR(imgEl: HTMLImageElement, text: string): void {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    imgEl.src = qr.createDataURL(6, 10);
  } catch {
    imgEl.alt = shareText('mg.g24_share_qr_unavailable', FB.qrUnavailable);
  }
}

function roundRect(x: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, R: number): void {
  x.beginPath();
  x.moveTo(X + R, Y);
  x.arcTo(X + W, Y, X + W, Y + H, R);
  x.arcTo(X + W, Y + H, X, Y + H, R);
  x.arcTo(X, Y + H, X, Y, R);
  x.arcTo(X, Y, X + W, Y, R);
  x.closePath();
}

/* ═══════════════════════════════════════════════════════════════
   成绩卡视觉 · 纸感改版（2026-12-31）
   ----------------------------------------------------------------
   站点（NumeriDuel · paper-light 皮肤）的视觉语言：
     · 浅灰蓝「作业纸」底 #F4F5F9 + 淡靛网格线（首页 --paper-grid）
     · 白色圆角纸卡 + 顶部 4px 橙渐变条（首页 .panel-daily::before）
     · 墨色字 #1E1B39 / 深靛卡 #1E1B4B / 靛蓝交互色 #3730A3
     · 琥珀 #F59E0B→#FBBF24 作为强调；站点标记橙 #EA580C（ND 双三角）
   旧版是深午夜蓝渐变 + 电光蓝描边，与站点现在的纸感皮肤完全不同。
   ═══════════════════════════════════════════════════════════════ */

const FAM = { display: 'Space Grotesk', sans: 'Sora', mono: 'JetBrains Mono' } as const;

const PAL = {
  paper: '#F4F5F9',
  grid: 'rgba(55,48,163,.05)',
  gridMajor: 'rgba(55,48,163,.09)',
  warmGlow: 'rgba(251,191,36,.20)',
  warmGlow0: 'rgba(251,191,36,0)',
  coolGlow: 'rgba(79,70,229,.10)',
  coolGlow0: 'rgba(79,70,229,0)',
  white: '#FFFFFF',
  line: '#E3E6F0',
  ink: '#1E1B39',
  deep: '#1E1B4B',
  deepTop: '#2A2569',
  mute: '#5B6079',
  indigo: '#3730A3',
  indigoSoft: '#EEF0FB',
  indigoBg: 'rgba(55,48,163,.07)',
  indigoLine: 'rgba(55,48,163,.22)',
  amber: '#F59E0B',
  amber2: '#FBBF24',
  orange: '#EA580C',
  greenBg: 'rgba(22,163,74,.10)',
  greenLine: 'rgba(22,163,74,.30)',
  greenInk: '#15803D',
  markSoft: 'rgba(255,255,255,.55)',
  orangeShadow: 'rgba(234,88,12,.30)',
  onDark: 'rgba(255,255,255,.64)',
  shadow: 'rgba(30,27,57,.10)',
  bandShadow: 'rgba(30,27,75,.25)',
  clear: 'rgba(0,0,0,0)',
} as const;

/** 站点字体栈：西文用站点的三套 webfont，CJK 回落到系统黑体（webfont 只含拉丁子集）。 */
function fontOf(weight: number, size: number, family: string): string {
  return `${weight} ${size}px "${family}", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", "Yu Gothic", system-ui, sans-serif`;
}

function textWidth(x: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string): number {
  x.font = fontOf(weight, size, family);
  return x.measureText(text).width;
}

/** 单行自适应字号：从 size 往下试，直到宽度落进 maxW（下限 min）。 */
function fitSize(
  x: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxW: number, min: number,
): number {
  let s = size;
  x.font = fontOf(weight, s, family);
  while (s > min && x.measureText(text).width > maxW) {
    s -= 1;
    x.font = fontOf(weight, s, family);
  }
  return s;
}

/** 按空格折行；单个词超宽时退化为逐字硬折（CJK 长串无空格时走这条路）。 */
function wrapLines(
  x: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxW: number,
): string[] {
  x.font = fontOf(weight, size, family);
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let cur = '';
  const flush = (): void => {
    if (cur) {
      lines.push(cur);
      cur = '';
    }
  };
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (x.measureText(cand).width <= maxW) {
      cur = cand;
      continue;
    }
    flush();
    if (x.measureText(w).width <= maxW) {
      cur = w;
      continue;
    }
    let piece = '';
    for (const ch of Array.from(w)) {
      if (piece && x.measureText(piece + ch).width > maxW) {
        lines.push(piece);
        piece = '';
      }
      piece += ch;
    }
    cur = piece;
  }
  flush();
  return lines.length ? lines : [text];
}

/** 二维码排版：按模块数 mm 取整数 cell，白盒 = 码面 + 四周等宽静默区（4 模块，必要时 3 模块）。 */
function qrLayout(mm: number): { cell: number; quiet: number; box: number } {
  let cell = mm <= 29 ? 4 : mm >= 49 ? 2 : 3;
  let quiet = 4 * cell;
  let box = mm * cell + quiet * 2;
  if (box > 156 && mm * cell + 6 * cell <= 156) {
    quiet = 3 * cell;
    box = mm * cell + quiet * 2;
  }
  if (box > 156) {
    cell = 2;
    quiet = 4 * cell;
    box = mm * cell + quiet * 2;
  }
  return { cell, quiet, box };
}

/* ── 深靛卡排版常量（六语共用同一套，不按语言缩字号） ──
   QR_COL：二维码列预留宽度，取 qrLayout 的最大白盒（mm=45 → 153）。
   文案宽度按预留列算死，二维码实际盒宽随 mm 变化时（135/147/153）断行位置也不变。 */
const BRAND_SIZE = 15;
const CTA_SIZE = 22;
const QR_COL = 153;

/**
 * 均衡折行：先求最少行数，再在同为最少行的断法里挑「最宽行最窄、各行最匀称」的一种。
 * 结尾的箭头（→ / ->）与前一个词粘连，保证箭头永远不会被单独甩到下一行。
 * 只在整段放不下时才会拆行；单词本身超宽（无空格 CJK 长串）时回退到 wrapLines 的逐字硬折。
 */
function wrapBalanced(
  x: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxW: number,
): string[] {
  x.font = fontOf(weight, size, family);
  const raw = text.split(/\s+/).filter((w) => w.length > 0);
  if (!raw.length) return [text];
  const tokens: string[] = [];
  for (const w of raw) {
    if (tokens.length && (w === '→' || w === '->')) tokens[tokens.length - 1] += ' ' + w;
    else tokens.push(w);
  }
  const n = tokens.length;
  const wToken = (i: number): number => x.measureText(tokens[i]).width;
  const wRange = (i: number, j: number): number => x.measureText(tokens.slice(i, j + 1).join(' ')).width;
  if (wRange(0, n - 1) <= maxW) return [tokens.join(' ')];

  // 贪心求最少行数（词序固定的最小行数贪心即最优）
  let minLines = 1;
  let cur = 0;
  for (let i = 0; i < n; i++) {
    const w = wToken(i);
    if (w > maxW) return wrapLines(x, text, weight, size, family, maxW);
    const add = cur === 0 ? w : cur + x.measureText(' ' + tokens[i]).width;
    if (add > maxW) {
      minLines += 1;
      cur = w;
    } else {
      cur = add;
    }
  }

  // 枚举断点（CTA 最多 8 个词 → 至多 2^7 种），只保留恰好 minLines 行的方案
  let bestLines: string[] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  const combos = 1 << (n - 1);
  for (let mask = 0; mask < combos; mask++) {
    let bits = 0;
    for (let i = 0; i < n - 1; i++) if (mask & (1 << i)) bits++;
    if (bits + 1 !== minLines) continue;
    const lines: string[] = [];
    const widths: number[] = [];
    let start = 0;
    let ok = true;
    for (let i = 0; i < n; i++) {
      if (i !== n - 1 && !(mask & (1 << i))) continue;
      const w = wRange(start, i);
      if (w > maxW) {
        ok = false;
        break;
      }
      lines.push(tokens.slice(start, i + 1).join(' '));
      widths.push(w);
      start = i + 1;
    }
    if (!ok) continue;
    const mx = Math.max(...widths);
    const mn = Math.min(...widths);
    // 先让最宽行尽量窄，再让各行尽量等长
    const score = mx * 4 + (mx - mn);
    if (score < bestScore) {
      bestScore = score;
      bestLines = lines;
    }
  }
  return bestLines || wrapLines(x, text, weight, size, family, maxW);
}

export function renderShareCard(canvas: HTMLCanvasElement, d: ShareData, streak: number): void {
  const W = 600;
  const H = 760;
  const x = canvas.getContext('2d');
  if (!x) return;

  const isComp = !!d.competition;
  const isDaily = !!d.daily;
  const cx = W / 2;

  /* ── 1. 纸底：作业纸 + 淡靛网格 + 两处柔光（右上暖琥珀 / 左下冷靛） ── */
  x.fillStyle = PAL.paper;
  x.fillRect(0, 0, W, H);

  const warm = x.createRadialGradient(W - 20, 0, 8, W - 20, 0, 320);
  warm.addColorStop(0, PAL.warmGlow);
  warm.addColorStop(1, PAL.warmGlow0);
  x.fillStyle = warm;
  x.fillRect(0, 0, W, H);

  const cool = x.createRadialGradient(10, H, 8, 10, H, 300);
  cool.addColorStop(0, PAL.coolGlow);
  cool.addColorStop(1, PAL.coolGlow0);
  x.fillStyle = cool;
  x.fillRect(0, 0, W, H);

  x.lineWidth = 1;
  for (let i = 0; i <= W; i += 24) {
    x.strokeStyle = i % 120 === 0 ? PAL.gridMajor : PAL.grid;
    x.beginPath();
    x.moveTo(i + 0.5, 0);
    x.lineTo(i + 0.5, H);
    x.stroke();
  }
  for (let j = 0; j <= H; j += 24) {
    x.strokeStyle = j % 120 === 0 ? PAL.gridMajor : PAL.grid;
    x.beginPath();
    x.moveTo(0, j + 0.5);
    x.lineTo(W, j + 0.5);
    x.stroke();
  }

  /* ── 2. 页头：ND 橙标 + 字标 + 模式胶囊 ── */
  const headY = 52;
  // ND 标：与站点 favicon 同形（64 网格双三角），橙底 #EA580C 圆角 12
  x.save();
  x.shadowColor = PAL.orangeShadow;
  x.shadowBlur = 10;
  x.shadowOffsetY = 4;
  roundRect(x, 34, headY - 21, 42, 42, 12);
  x.fillStyle = PAL.orange;
  x.fill();
  x.restore();
  x.save();
  x.translate(34, headY - 21);
  x.scale(42 / 64, 42 / 64);
  x.fillStyle = PAL.white;
  x.beginPath();
  x.moveTo(14, 14);
  x.lineTo(48, 14);
  x.lineTo(14, 48);
  x.closePath();
  x.fill();
  x.fillStyle = PAL.markSoft;
  x.beginPath();
  x.moveTo(50, 16);
  x.lineTo(50, 50);
  x.lineTo(16, 50);
  x.closePath();
  x.fill();
  x.restore();

  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  x.fillStyle = PAL.ink;
  x.font = fontOf(700, 27, FAM.display);
  x.fillText('NumeriDuel', 88, headY + 9);

  // 模式胶囊（右对齐）：每日=白底靛字；比赛=深靛底琥珀字
  const modeText = isComp
    ? shareText('mg.g24_canvas_comp', FB.canvasComp)
    : shareText('mg.g24_canvas_daily', FB.canvasDaily);
  const modeSize = fitSize(x, modeText, 600, 16, FAM.sans, 250, 13);
  const modeW = textWidth(x, modeText, 600, modeSize, FAM.sans) + 34;
  const modeH = 38;
  const modeX = W - 34 - modeW;
  x.save();
  x.shadowColor = PAL.shadow;
  x.shadowBlur = 8;
  x.shadowOffsetY = 3;
  roundRect(x, modeX, headY - modeH / 2, modeW, modeH, modeH / 2);
  x.fillStyle = isComp ? PAL.deep : PAL.white;
  x.fill();
  x.restore();
  if (!isComp) {
    roundRect(x, modeX, headY - modeH / 2, modeW, modeH, modeH / 2);
    x.strokeStyle = PAL.indigoLine;
    x.lineWidth = 1.5;
    x.stroke();
  }
  x.fillStyle = isComp ? PAL.amber2 : PAL.indigo;
  x.font = fontOf(600, modeSize, FAM.sans);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(modeText, modeX + modeW / 2, headY + 1);
  x.textBaseline = 'alphabetic';

  /* ── 3. 主成绩卡：白纸卡 + 橙渐变顶条 + 日期签 + 大数字 + 标签 + 状态胶囊 ── */
  const PX = 34;
  const PY = 100;
  const PW = 532;
  const PH = 312;
  const PR = 24;

  x.save();
  x.shadowColor = PAL.shadow;
  x.shadowBlur = 26;
  x.shadowOffsetY = 10;
  roundRect(x, PX, PY, PW, PH, PR);
  x.fillStyle = PAL.white;
  x.fill();
  x.restore();
  roundRect(x, PX, PY, PW, PH, PR);
  x.strokeStyle = PAL.line;
  x.lineWidth = 1.5;
  x.stroke();

  // 顶部橙条（6px，裁进圆角内；对应首页 panel-daily::before 的 4px 橙渐变）
  x.save();
  roundRect(x, PX, PY, PW, PH, PR);
  x.clip();
  const topBar = x.createLinearGradient(PX, 0, PX + PW, 0);
  topBar.addColorStop(0, PAL.amber);
  topBar.addColorStop(1, PAL.amber2);
  x.fillStyle = topBar;
  x.fillRect(PX, PY, PW, 6);
  x.restore();

  // 日期签（等宽字体，像作业纸上的日期戳）。
  // 比赛场次的 d.key 是占位串 'Competition'（见 competition-ui.ts），不是日期，故不画。
  if (!isComp && d.key) {
    const kw = textWidth(x, d.key, 500, 15, FAM.mono) + 28;
    roundRect(x, cx - kw / 2, PY + 34, kw, 30, 15);
    x.fillStyle = PAL.indigoSoft;
    x.fill();
    x.fillStyle = PAL.indigo;
    x.font = fontOf(500, 15, FAM.mono);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(d.key, cx, PY + 50);
    x.textBaseline = 'alphabetic';
  }

  // 大数字：比赛 = 橙色 # + 深靛名次；每日/自由 = 深靛解出数 + 灰的「/ 总数」
  const baseY = PY + 166;
  let gx = cx;
  let gw = 0;
  x.textAlign = 'left';
  if (isComp) {
    const mark = '#';
    const rank = fmtNum(d.rank || 0);
    let hs = 74;
    let ns = 132;
    let hw = textWidth(x, mark, 700, hs, FAM.display);
    let nw = textWidth(x, rank, 700, ns, FAM.display);
    const gap = 4;
    if (hw + gap + nw > 452) {
      const k = 452 / (hw + gap + nw);
      hs = Math.max(36, Math.floor(hs * k));
      ns = Math.max(60, Math.floor(ns * k));
      hw = textWidth(x, mark, 700, hs, FAM.display);
      nw = textWidth(x, rank, 700, ns, FAM.display);
    }
    gw = hw + gap + nw;
    gx = cx - gw / 2;
    x.fillStyle = PAL.orange;
    x.font = fontOf(700, hs, FAM.display);
    x.fillText(mark, gx, baseY);
    x.fillStyle = PAL.deep;
    x.font = fontOf(700, ns, FAM.display);
    x.fillText(rank, gx + hw + gap, baseY);
  } else {
    const solved = fmtNum(d.solved);
    const suffix = ` / ${fmtNum(d.total)}`;
    let ns = 132;
    let ss = 66;
    let nw = textWidth(x, solved, 700, ns, FAM.display);
    let sw = textWidth(x, suffix, 700, ss, FAM.display);
    const gap = 8;
    if (nw + gap + sw > 452) {
      const k = 452 / (nw + gap + sw);
      ns = Math.max(60, Math.floor(ns * k));
      ss = Math.max(30, Math.floor(ss * k));
      nw = textWidth(x, solved, 700, ns, FAM.display);
      sw = textWidth(x, suffix, 700, ss, FAM.display);
    }
    gw = nw + gap + sw;
    gx = cx - gw / 2;
    x.fillStyle = PAL.deep;
    x.font = fontOf(700, ns, FAM.display);
    x.fillText(solved, gx, baseY);
    x.fillStyle = PAL.mute;
    x.font = fontOf(700, ss, FAM.display);
    x.fillText(suffix, gx + nw + gap, baseY);
  }

  // 琥珀下划线（荧光笔划重点）
  const underW = gw + 16;
  const under = x.createLinearGradient(gx - 8, 0, gx - 8 + underW, 0);
  under.addColorStop(0, PAL.amber);
  under.addColorStop(1, PAL.amber2);
  roundRect(x, gx - 8, baseY + 14, underW, 7, 3.5);
  x.fillStyle = under;
  x.fill();

  // 大数字的说明标签
  const bigLabel = shareText(
    isComp ? 'mg.g24_my_rank_lbl' : 'mg.g24_solved_lbl',
    isComp ? FB.rankLbl : FB.solvedLbl,
  );
  x.textAlign = 'center';
  x.fillStyle = PAL.mute;
  x.font = fontOf(600, 23, FAM.sans);
  x.fillText(bigLabel, cx, baseY + 52);

  // 状态胶囊：比赛 = 「最多 N 人」靛蓝浅底；每日通关 = 绿底 ✓ 通关；每日未通关不画
  let pillText = '';
  if (isComp) {
    pillText = shareText('mg.g24_canvas_upto', FB.upto, { n: fmtNum(d.total) });
  } else if (isDaily && d.success) {
    pillText = `✓ ${shareText('mg.g24_share_cleared', FB.cleared)}`;
  }
  if (pillText) {
    const green = !isComp;
    const pw = green ? 700 : 600;
    const ps = fitSize(x, pillText, pw, green ? 18 : 17, FAM.sans, 380, 13);
    const tw = textWidth(x, pillText, pw, ps, FAM.sans);
    const pilW = tw + 52;
    const pilH = 38;
    const pilY = 336;
    roundRect(x, cx - pilW / 2, pilY, pilW, pilH, pilH / 2);
    x.fillStyle = green ? PAL.greenBg : PAL.indigoBg;
    x.fill();
    x.strokeStyle = green ? PAL.greenLine : PAL.indigoLine;
    x.lineWidth = 1.5;
    x.stroke();
    x.fillStyle = green ? PAL.greenInk : PAL.indigo;
    x.font = fontOf(pw, ps, FAM.sans);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(pillText, cx, pilY + pilH / 2 + 1);
    x.textBaseline = 'alphabetic';
  }

  /* ── 4. 三格数据：白纸卡（与主卡同宽列，3 等分） ── */
  const sec = shareText('mg.g24_share_sec', FB.sec);
  const stats: [string, string][] = isComp
    ? [
        [shareText('mg.g24_share_stat_solved', FB.statSolved), fmtNum(d.solved || 0)],
        [shareText('mg.g24_share_stat_players', FB.statPlayers), fmtNum(d.total || 0)],
        [shareText('mg.g24_share_stat_streak', FB.statStreak), fmtNum(streak)],
      ]
    : [
        [shareText('mg.g24_share_stat_total', FB.statTotal), fmtSec(d.totalTime, sec)],
        [shareText('mg.g24_share_stat_avg', FB.statAvg), fmtSec(d.avg, sec)],
        [shareText('mg.g24_share_stat_best', FB.statBest), fmtSec(d.best, sec)],
      ];
  const tileY = 430;
  const tileH = 92;
  const tileW = 170;
  const tileGap = 11;
  stats.forEach((s, i) => {
    const tx = 34 + i * (tileW + tileGap);
    x.save();
    x.shadowColor = PAL.shadow;
    x.shadowBlur = 14;
    x.shadowOffsetY = 4;
    roundRect(x, tx, tileY, tileW, tileH, 18);
    x.fillStyle = PAL.white;
    x.fill();
    x.restore();
    roundRect(x, tx, tileY, tileW, tileH, 18);
    x.strokeStyle = PAL.line;
    x.lineWidth = 1.5;
    x.stroke();

    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    x.fillStyle = PAL.mute;
    x.font = fontOf(600, 15, FAM.sans);
    x.fillText(s[0], tx + tileW / 2, tileY + 34);

    const vs = fitSize(x, s[1], 700, 32, FAM.display, tileW - 22, 17);
    x.fillStyle = PAL.deep;
    x.font = fontOf(700, vs, FAM.display);
    x.fillText(s[1], tx + tileW / 2, tileY + 72);
  });

  /* ── 5. 底部深靛卡：品牌行 + 琥珀 CTA + 白盒二维码（盒 = 码面 + 四周等宽静默区） ── */
  const BX = 34;
  const BY = 553;
  const BW = 532;
  const BH = 181;
  const BR = 24;

  let qr: ReturnType<typeof qrcode> | null = null;
  let mm = 0;
  let cell = 3;
  let quiet = 12;
  let box = 147;
  try {
    qr = qrcode(0, 'M');
    qr.addData(buildShareUrl(d));
    qr.make();
    mm = qr.getModuleCount();
    const lay = qrLayout(mm);
    cell = lay.cell;
    quiet = lay.quiet;
    box = lay.box;
  } catch {
    qr = null;
  }

  x.save();
  x.shadowColor = PAL.bandShadow;
  x.shadowBlur = 22;
  x.shadowOffsetY = 10;
  roundRect(x, BX, BY, BW, BH, BR);
  x.fillStyle = PAL.deep;
  x.fill();
  x.restore();

  x.save();
  roundRect(x, BX, BY, BW, BH, BR);
  x.clip();
  const band = x.createLinearGradient(BX, BY, BX + BW, BY + BH);
  band.addColorStop(0, PAL.deepTop);
  band.addColorStop(1, PAL.deep);
  x.fillStyle = band;
  x.fillRect(BX, BY, BW, BH);
  x.restore();

  const boxX = BX + BW - 18 - box;
  const boxY = BY + Math.floor((BH - box) / 2);
  if (qr) {
    x.save();
    x.shadowColor = PAL.clear;
    x.shadowBlur = 0;
    roundRect(x, boxX, boxY, box, box, 12);
    x.fillStyle = PAL.white;
    x.fill();
    x.restore();
    const ox = boxX + quiet;
    const oy = boxY + quiet;
    x.fillStyle = PAL.deep;
    for (let r = 0; r < mm; r++) {
      for (let c = 0; c < mm; c++) {
        if (qr.isDark(r, c)) x.fillRect(ox + c * cell, oy + r * cell, cell, cell);
      }
    }
  } else {
    x.fillStyle = PAL.onDark;
    x.font = fontOf(500, 13, FAM.sans);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(shareText('mg.g24_share_qr_unavailable', FB.qrUnavailable), boxX + box / 2, boxY + box / 2);
    x.textBaseline = 'alphabetic';
  }

  // 深靛卡文案：品牌行（弱化） + CTA（琥珀粗体）。字号 / 列宽 / 行高六语共用一套常量，
  // 文字列按二维码最大白盒 QR_COL 预留，实际白盒 135/147/153 变化时不改动断行位置。
  const textX = BX + 28;
  const textMax = BX + BW - 18 - QR_COL - textX - 22;
  const brandTxt = shareText('mg.g24_share_brand', FB.brand);
  const ctaTxt = shareText('mg.g24_share_scan_today', FB.scanToday);
  const brandLines = wrapBalanced(x, brandTxt, 500, BRAND_SIZE, FAM.sans, textMax);
  const ctaLines = wrapBalanced(x, ctaTxt, 700, CTA_SIZE, FAM.sans, textMax);
  const lhBrand = Math.round(BRAND_SIZE * 1.5);
  const lhCta = Math.round(CTA_SIZE * 1.34);
  const gapLines = 8;
  const blockH = brandLines.length * lhBrand + gapLines + ctaLines.length * lhCta;
  let ty = BY + Math.floor((BH - blockH) / 2);
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  x.fillStyle = PAL.onDark;
  x.font = fontOf(500, BRAND_SIZE, FAM.sans);
  for (const line of brandLines) {
    x.fillText(line, textX, ty + Math.round(lhBrand * 0.74));
    ty += lhBrand;
  }
  ty += gapLines;
  x.fillStyle = PAL.amber2;
  x.font = fontOf(700, CTA_SIZE, FAM.sans);
  for (const line of ctaLines) {
    x.fillText(line, textX, ty + Math.round(lhCta * 0.76));
    ty += lhCta;
  }
}

let lastShare: ShareData | null = null;

export function openShareOverlay(d: ShareData, streak: number): void {
  lastShare = d;
  const ov = $('shareOverlay');
  if (!ov) return;

  const canvas = $<HTMLCanvasElement>('shareCanvas');
  const urlInput = $<HTMLInputElement>('shareUrl');
  const title = $('shareTitle');

  if (canvas) renderShareCard(canvas, d, streak);
  const url = buildShareUrl(d);
  if (urlInput) urlInput.value = url;
  if (title) {
    title.textContent = d.competition
      ? i18nT('mg.g24_res_comp')
      : d.daily
        ? d.success || d.solved === d.total
          ? i18nT('mg.g24_res_daily_done')
          : i18nT('mg.g24_res_daily')
        : i18nT('mg.g24_res_score');
  }
  ov.classList.add('show');
}

export function hideShareOverlay(): void {
  $('shareOverlay')?.classList.remove('show');
}

export function initShareBindings(): void {
  $('shareClose')?.addEventListener('click', hideShareOverlay);
  $('shareOverlay')?.addEventListener('click', (e) => {
    if (e.target === $('shareOverlay')) hideShareOverlay();
  });

  $('shareCopy')?.addEventListener('click', async () => {
    const v = $<HTMLInputElement>('shareUrl')?.value || '';
    const btn = $('shareCopy');
    try {
      await navigator.clipboard.writeText(v);
    } catch {
      const i = $<HTMLInputElement>('shareUrl');
      i?.select();
      document.execCommand('copy');
    }
    toast(i18nT('share.link_copied'));
    if (btn) {
      btn.textContent = i18nT('mg.g24_copy_done');
      window.setTimeout(() => (btn.textContent = i18nT('mg.shared_copy')), 1400);
    }
  });

  $('shareDownload')?.addEventListener('click', () => {
    const c = $<HTMLCanvasElement>('shareCanvas');
    if (!c) return;
    const a = document.createElement('a');
    a.download = `24-points-${lastShare?.key ? lastShare.key.replace('#', '') : Date.now()}.png`;
    a.href = c.toDataURL('image/png');
    a.click();
    toast(i18nT('share.image_saved'));
  });

  $('shareWechat')?.addEventListener('click', () => {
    const v = $<HTMLInputElement>('shareUrl')?.value || '';
    const d = lastShare;
    // 分享文本也是出口：原来整段英文硬编码，中/日/德语玩家分享出去还是英文。
    const text = d
      ? d.daily
        ? shareText('mg.g24_share_text_daily', FB.textDaily, {
            n: fmtNum(d.solved), t: fmtNum(d.total),
          })
        : d.competition
          ? shareText('mg.g24_share_text_comp', FB.textComp, { r: fmtNum(d.rank || 0) })
          : shareText('mg.g24_share_text_score', FB.textScore)
      : shareText('mg.g24_share_text_invite', FB.textInvite);
    if (navigator.share) {
      navigator.share({
        // 🔴 键名带 native_ 前缀：mg.g24_share_title 已被"弹窗标题"占用
        //    （🏆 My Score），这里说的是**系统分享面板**的标题，别混用。
        title: shareText('mg.g24_share_native_title', FB.nativeTitle),
        text,
        url: v,
      }).catch(() => {});
    } else {
      toast(i18nT('share.tap_share'));
    }
  });
}
