import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Math Playground — Vite 后置 HTML 外壳装配插件（只改 dist 产物，不动源 HTML 与词典）
 *
 *  - 首页：移除旧 renderHomeV2 入口脚本，替换 #home-v2 为四色糖果分区 Playground 主页
 *  - 5 个游戏大厅：保留 lobby.ts 依赖的全部真实 ID 与 a.mode[data-mode] 链接契约
 *  - 4 个 Hub 页（daily / me / shop / worksheets）：DOM 与 ID 完整保留，换 pgNav 与糖果皮肤
 *  - 5 个游戏对局页：DOM 与脚本完全不动，仅追加 pg-game-page 与玩具皮肤 CSS
 *  - 预览子域（*.mathduel-games.pages.dev）由 functions/index.js 放行 "/"，正式域 301 字节级不变
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

const SLUGS = ['24-game', 'sudoku', 'sudoku-6x6', 'sudoku-4x4', 'equation-pyramid'] as const;
type Slug = (typeof SLUGS)[number];

const NAV_KEY: Record<Slug, string> = {
  '24-game': 'nav.game_24',
  sudoku: 'mp.game_sudoku9',
  'sudoku-6x6': 'mp.game_sudoku6',
  'sudoku-4x4': 'mp.game_sudoku4',
  'equation-pyramid': 'mp.game_pyramid',
};

const KW: Record<Slug, string> = {
  '24-game': '24 game twenty four 二十四点 24点 24ゲーム 24점 arithmetic cards',
  sudoku: 'sudoku 9x9 数独 9x9 ナンプレ sudoku 9x9 숫자 grid',
  'sudoku-6x6': 'sudoku 6x6 六宫数独 6x6 数独 6x6 ミニ数独 sudoku junior',
  'sudoku-4x4': 'sudoku 4x4 四宫数独 kids 儿童数独 4x4 キッズ sudoku kids',
  'equation-pyramid': 'equation pyramid 金字塔 等式算式ピラミッド pyramid math equation',
};

const TAGS: Record<Slug, string> = {
  '24-game': 'numbers battle',
  sudoku: 'sudoku battle',
  'sudoku-6x6': 'sudoku battle',
  'sudoku-4x4': 'sudoku battle',
  'equation-pyramid': 'numbers battle',
};

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
  'meta', 'param', 'source', 'track', 'wbr',
]);

interface NodeInfo {
  start: number;
  openEnd: number;
  closeStart: number;
  end: number;
  openTag: string;
  closeTag: string;
  outer: string;
  inner: string;
  tag: string;
}

interface ChildPart {
  kind: 'element' | 'raw';
  start: number;
  end: number;
  node?: NodeInfo;
  raw: string;
}

function createDoc(html: string) {
  const low = html.toLowerCase();

  function readOpen(pos: number) {
    let i = pos + 1;
    if (html[i] === '/') i++;
    const nameStart = i;
    while (i < html.length && /[a-zA-Z0-9:-]/.test(html[i])) i++;
    const name = html.slice(nameStart, i).toLowerCase();
    let quote = '';
    while (i < html.length) {
      const c = html[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === '>') {
        i++;
        break;
      }
      i++;
    }
    const openTag = html.slice(pos, i);
    return {
      name,
      openEnd: i,
      openTag,
      selfClosing: /\/\s*>$/.test(openTag) || VOID_TAGS.has(name),
    };
  }

  function extractAt(pos: number): NodeInfo {
    const o = readOpen(pos);
    if (o.selfClosing) {
      return {
        start: pos, openEnd: o.openEnd, closeStart: o.openEnd, end: o.openEnd,
        openTag: o.openTag, closeTag: '', outer: o.openTag, inner: '', tag: o.name,
      };
    }
    let depth = 1;
    let i = o.openEnd;
    while (i < html.length) {
      const lt = html.indexOf('<', i);
      if (lt === -1) break;
      if (html.startsWith('<!--', lt)) {
        const ec = html.indexOf('-->', lt + 4);
        i = ec === -1 ? html.length : ec + 3;
        continue;
      }
      if (html[lt + 1] === '!' || html[lt + 1] === '?') {
        const gt = html.indexOf('>', lt + 2);
        i = gt === -1 ? html.length : gt + 1;
        continue;
      }
      if (html[lt + 1] === '/') {
        const op = readOpen(lt);
        if (op.name === o.name) {
          depth--;
          if (depth === 0) {
            return {
              start: pos, openEnd: o.openEnd, closeStart: lt, end: op.openEnd,
              openTag: o.openTag, closeTag: html.slice(lt, op.openEnd),
              outer: html.slice(pos, op.openEnd), inner: html.slice(o.openEnd, lt), tag: o.name,
            };
          }
        }
        i = op.openEnd;
        continue;
      }
      if (!/[a-zA-Z]/.test(html[lt + 1] || '')) {
        i = lt + 1;
        continue;
      }
      const op = readOpen(lt);
      if (op.name === 'script' || op.name === 'style') {
        const cl = low.indexOf('</' + op.name, op.openEnd);
        const gt = cl === -1 ? html.length : html.indexOf('>', cl + 2 + op.name.length);
        i = gt === -1 ? html.length : gt + 1;
        continue;
      }
      if (op.name === o.name && !op.selfClosing) depth++;
      i = op.openEnd;
    }
    return {
      start: pos, openEnd: o.openEnd, closeStart: html.length, end: html.length,
      openTag: o.openTag, closeTag: '', outer: html.slice(pos), inner: html.slice(o.openEnd), tag: o.name,
    };
  }

  function topLevel(start: number, end: number): ChildPart[] {
    const out: ChildPart[] = [];
    let pos = start;
    while (pos < end) {
      if (html[pos] !== '<') {
        const lt = html.indexOf('<', pos);
        const stop = lt === -1 || lt > end ? end : lt;
        out.push({ kind: 'raw', start: pos, end: stop, raw: html.slice(pos, stop) });
        pos = stop;
        continue;
      }
      if (html.startsWith('<!--', pos)) {
        const ec = html.indexOf('-->', pos + 4);
        const stop = ec === -1 ? end : Math.min(end, ec + 3);
        out.push({ kind: 'raw', start: pos, end: stop, raw: html.slice(pos, stop) });
        pos = stop;
        continue;
      }
      if (html[pos + 1] === '!' || html[pos + 1] === '?' || !/[a-zA-Z]/.test(html[pos + 1] || '')) {
        const gt = html.indexOf('>', pos + 1);
        const stop = gt === -1 ? end : Math.min(end, gt + 1);
        out.push({ kind: 'raw', start: pos, end: stop, raw: html.slice(pos, stop) });
        pos = stop;
        continue;
      }
      const node = extractAt(pos);
      out.push({ kind: 'element', start: pos, end: node.end, node, raw: node.outer });
      pos = node.end;
    }
    return out;
  }

  function findAll(pred: (n: NodeInfo) => boolean): NodeInfo[] {
    const out: NodeInfo[] = [];
    function walk(s: number, e: number) {
      for (const part of topLevel(s, e)) {
        if (part.kind !== 'element' || !part.node) continue;
        const n = part.node;
        if (pred(n)) out.push(n);
        if (!n.closeTag) continue;
        walk(n.openEnd, n.closeStart);
      }
    }
    walk(0, html.length);
    return out;
  }

  function findById(id: string): NodeInfo | null {
    const arr = findAll((n) => getAttr(n.openTag, 'id') === id);
    return arr.length ? arr[0] : null;
  }

  return { html, topLevel, findAll, findById, extractAt };
}

function getAttr(openTag: string, name: string): string | null {
  const re = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
  const m = re.exec(openTag);
  if (!m) return null;
  return m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : (m[3] || '');
}

function hasClass(openTag: string, cls: string): boolean {
  const c = getAttr(openTag, 'class') || '';
  return c.split(/\s+/).includes(cls);
}

function setClass(openTag: string, value: string): string {
  if (/\sclass\s*=/.test(openTag)) {
    return openTag.replace(/\sclass\s*=\s*("[^"]*"|'[^']*')/i, ` class="${value}"`);
  }
  return openTag.replace(/^<([a-zA-Z0-9:-]+)/, `<$1 class="${value}"`);
}

function addClass(openTag: string, ...classes: string[]): string {
  const list = (getAttr(openTag, 'class') || '').split(/\s+/).filter(Boolean);
  for (const c of classes) if (!list.includes(c)) list.push(c);
  return setClass(openTag, list.join(' '));
}

function setOpenTag(outer: string, newOpenTag: string): string {
  const doc = createDoc(outer);
  const n = doc.extractAt(0);
  return n.closeTag ? newOpenTag + n.inner + n.closeTag : newOpenTag;
}

function cleanMainClass(outer: string): string {
  const n = createDoc(outer).extractAt(0);
  const list = (getAttr(n.openTag, 'class') || '').split(/\s+/).filter((c) => c && c !== 'main');
  return setOpenTag(outer, setClass(n.openTag, list.join(' ')));
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function removeAttr(openTag: string, name: string): string {
  return openTag.replace(new RegExp('\\s+' + name + '(?:\\s*=\\s*(?:"[^"]*"|\'[^\']*\'|[^\\s>]+))?', 'gi'), '');
}

let enCache: Record<string, unknown> | null = null;
function enDict(): Record<string, unknown> {
  if (!enCache) enCache = JSON.parse(readFileSync(resolve(ROOT, 'public/i18n/en.json'), 'utf8'));
  return enCache!;
}
let zhCache: Record<string, unknown> | null = null;
function zhDict(): Record<string, unknown> {
  if (!zhCache) zhCache = JSON.parse(readFileSync(resolve(ROOT, 'public/i18n/zh.json'), 'utf8'));
  return zhCache!;
}
function tZh(key: string): string {
  let cur: unknown = zhDict();
  for (const p of key.split('.')) {
    if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[p];
    } else return key;
  }
  return typeof cur === 'string' ? cur : key;
}
function tEn(key: string): string {
  let cur: unknown = enDict();
  for (const p of key.split('.')) {
    if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[p];
    } else return key;
  }
  return typeof cur === 'string' ? cur : key;
}
function bi(key: string): string {
  return `<span data-i18n="${key}">${esc(tEn(key))}</span>`;
}

const ICO_PLAY = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.8c0-1.2 1.3-1.9 2.3-1.3l11 7.2c1 .6 1 2 0 2.6l-11 7.2c-1 .6-2.3-.1-2.3-1.3V4.8z"/></svg>`;
const ICO_BOLT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/></svg>`;
const ICO_GRID = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9h17M3.5 15h17M9 3.5v17M15 3.5v17"/></svg>`;
const ICO_CHECK_CIRCLE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

const ART_SOLO = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <rect x="18" y="22" width="84" height="80" rx="20" fill="#ffffff" stroke="#002b50" stroke-width="4"/>
  <rect x="30" y="34" width="26" height="24" rx="7" fill="#7cc8ff"/>
  <rect x="64" y="34" width="26" height="24" rx="7" fill="#ffe169"/>
  <rect x="30" y="66" width="26" height="24" rx="7" fill="#7ef5d8"/>
  <rect x="64" y="66" width="26" height="24" rx="7" fill="#ffc7d9"/>
  <path d="M60 34v56M30 62h60" stroke="#002b50" stroke-width="3.4"/>
  <circle cx="94" cy="26" r="15" fill="#ffe169" stroke="#002b50" stroke-width="3.6"/>
  <path d="M94 19v14M87 26h14" stroke="#002b50" stroke-width="3.4" stroke-linecap="round"/>
</svg>`;

const ART_CAL = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <rect x="20" y="26" width="80" height="76" rx="18" fill="#ffffff" stroke="#002b50" stroke-width="4"/>
  <path d="M20 46h80" stroke="#002b50" stroke-width="4"/>
  <rect x="22" y="28" width="76" height="18" rx="10" fill="#f59e0b"/>
  <rect x="33" y="16" width="10" height="18" rx="5" fill="#002b50"/><rect x="77" y="16" width="10" height="18" rx="5" fill="#002b50"/>
  <circle cx="60" cy="76" r="17" fill="#ffe169" stroke="#002b50" stroke-width="3.5"/>
  <text x="60" y="84" text-anchor="middle" font-family="Fredoka, Arial, sans-serif" font-weight="700" font-size="23" fill="#002b50">24</text>
</svg>`;

const ART_FRIEND = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <g transform="rotate(-12 43 62)">
    <rect x="17" y="31" width="52" height="66" rx="14" fill="#7ef5d8" stroke="#002b50" stroke-width="3.8"/>
    <circle cx="43" cy="54" r="11" fill="#ffffff" stroke="#002b50" stroke-width="3.4"/>
    <path d="M27 86c3-11 10-14 16-14s13 3 16 14" fill="#ffffff" stroke="#002b50" stroke-width="3.4" stroke-linecap="round"/>
  </g>
  <g transform="rotate(11 79 62)">
    <rect x="53" y="27" width="52" height="66" rx="14" fill="#ffdc00" stroke="#002b50" stroke-width="3.8"/>
    <circle cx="79" cy="50" r="11" fill="#ffffff" stroke="#002b50" stroke-width="3.4"/>
    <path d="M63 82c3-11 10-14 16-14s13 3 16 14" fill="#ffffff" stroke="#002b50" stroke-width="3.4" stroke-linecap="round"/>
  </g>
  <circle cx="61" cy="72" r="15" fill="#ec4899" stroke="#002b50" stroke-width="3.5"/>
  <path d="M53 72l5.5 5.5L70 66" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const ART_BLITZ = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <rect x="51" y="13" width="18" height="11" rx="3" fill="#ef5b4c" stroke="#002b50" stroke-width="3.4"/>
  <path d="M45 16h30" stroke="#002b50" stroke-width="3.5" stroke-linecap="round"/>
  <circle cx="60" cy="68" r="35" fill="#ffffff" stroke="#002b50" stroke-width="4"/>
  <circle cx="60" cy="68" r="27" fill="#ffe4ee"/>
  <path d="M64 43L49 71h11l-5 21 20-29H63l1-20z" fill="#ff8fab" stroke="#002b50" stroke-width="3.2" stroke-linejoin="round"/>
</svg>`;

const ART_RANDOM = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <g transform="rotate(-12 60 62)">
    <rect x="22" y="24" width="76" height="76" rx="20" fill="#ffffff" stroke="#002b50" stroke-width="4.2"/>
    <circle cx="43" cy="45" r="6.5" fill="#8b5cf6"/><circle cx="77" cy="45" r="6.5" fill="#8b5cf6"/>
    <circle cx="60" cy="62" r="6.5" fill="#ec4899"/>
    <circle cx="43" cy="79" r="6.5" fill="#8b5cf6"/><circle cx="77" cy="79" r="6.5" fill="#8b5cf6"/>
  </g>
  <path d="M86 18l8-8 4 11 10 3-10 5-2 11-8-8z" fill="#ffe169" stroke="#002b50" stroke-width="2.8" stroke-linejoin="round"/>
</svg>`;

const ART_RACE = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <path d="M26 18v86" stroke="#002b50" stroke-width="6" stroke-linecap="round"/>
  <path d="M30 22h62l-14 18 14 18H30z" fill="#ffe169" stroke="#002b50" stroke-width="4" stroke-linejoin="round"/>
  <path d="M46 22v36M62 22v36" stroke="#002b50" stroke-width="3"/>
  <path d="M30 40h46" stroke="#002b50" stroke-width="3"/>
  <path d="M72 86h26M64 96h22" stroke="#0074e0" stroke-width="5" stroke-linecap="round"/>
</svg>`;

interface ModeStyle {
  stage: string;
  color: string;
  dot: string;
  chip: string;
  art: string;
}
const MODE_STYLES: Record<string, ModeStyle> = {
  solo: { stage: 'stage-blue', color: '#7cc8ff', dot: '#0074e0', chip: 'chip_solo', art: ART_SOLO },
  daily: { stage: 'stage-yellow', color: '#ffe169', dot: '#f59e0b', chip: 'chip_daily', art: ART_CAL },
  friend: { stage: 'stage-mint', color: '#7ef5d8', dot: '#14b8a6', chip: 'chip_friend', art: ART_FRIEND },
  timed: { stage: 'stage-pink', color: '#ffc7d9', dot: '#ec4899', chip: 'chip_timed', art: ART_BLITZ },
  random: { stage: 'stage-violet', color: '#c4b5fd', dot: '#8b5cf6', chip: 'chip_random', art: ART_RANDOM },
  race: { stage: 'stage-yellow', color: '#ffd39b', dot: '#ea580c', chip: 'chip_race', art: ART_RACE },
};

const PG_EN_FALLBACK: Record<string, string> = {
  home_h1_a: 'Numbers. Logic.', home_h1_b: 'Pure brain candy.',
  home_sub: 'Five bright math and logic games in one sunny playground. Race the clock, solve the daily grid or challenge a friend with a 6-character room code.',
  hero_badge: '5 math games · Free in your browser',
  play_math: 'Play 24 Game', browse_all: 'Browse all 5 games',
  trust_1: 'Free forever', trust_2: 'No download or sign-up', trust_3: 'Phone, tablet & desktop',
  point_1: 'Daily puzzles & streaks', point_2: 'Friend rooms with 6-char codes', point_3: 'Printable math worksheets',
  rail_h2: 'Five ways to flex your brain', rail_sub: 'Pick a game to open its lobby — solo, daily, timed and head-to-head modes inside.',
  open_lobby: 'Open lobby →',
  step1_t: 'Pick a game & mode', step1_b: 'From 24 Game duels to big 9×9 grids and gentle 4×4 puzzles.',
  step2_t: 'Solve solo or duel live', step2_b: 'Play at your own pace or invite a friend into a real-time room.',
  step3_t: 'Beat your best time', step3_b: 'Track daily streaks, local bests and global daily rankings.',
  hub_h2: 'Daily rituals & brain gym', hub_sub: 'Four real tools to keep your math muscle warm every day — no filler pages.',
  hub_daily_t: 'Daily Challenge', hub_daily_b: 'Five fresh puzzles a day across all five games. Keep your streak alive.',
  hub_ws_t: 'Worksheets', hub_ws_b: 'Generate printable practice sheets for 24 Game, Sudoku and Pyramid.',
  hub_me_t: 'My Journey', hub_me_b: 'Your local play calendar, streak calendar, badges and game history.',
  hub_shop_t: 'Coin Shop', hub_shop_b: 'Spend earned coins on avatars, emoji reactions and game boosters.',
  open_hub: 'Open →',
  dir_title: 'Find your math game', dir_sub: 'Every cover opens that game’s mode lobby — all five games are live and free.',
  filter_all: 'All games', filter_numbers: 'Numbers & equations', filter_sudoku: 'Sudoku grids', filter_battle: 'Friend battles',
  search_ph: 'Search math games… (e.g. 24, sudoku, 数独)',
  empty_t: 'No math games matched', empty_p: 'Try another keyword or reset the filters to see all 5 games.',
  reset_filters: 'Reset filters', other_cat_t: 'In the mood for something else?', games_unit: 'games',
  lobby_eyebrow: 'Math Playground · Free to play', quick_play: 'Quick play', all_modes: 'All modes below',
  lobby_float_a: 'Solo & friend modes', free_noreg: 'Free · No signup',
  choose_duel: 'Choose your mode', choose_duel_sub: 'Tap a card to select a mode, then launch from the bar below.',
  diff_h: 'Pick difficulty', start_cta: 'Start game', lb_title: 'Daily board & your bests',
  room_explore_t: 'Keep the streak going', room_explore_p: 'Jump into today’s five-puzzle set or print a practice sheet for offline brain training.',
  chip_solo: 'Practice · Your pace', chip_daily: 'Fixed seed · Daily board', chip_friend: 'Invite link · Room code',
  chip_timed: 'Clock on · Beat time', chip_random: 'Instant match · Random', chip_race: 'Live race · Fastest wins',
  search_aria: 'Search math games', random_aria: 'Open a random math game',
};
function tPgEn(key: string): string {
  return PG_EN_FALLBACK[key] || key;
}
function pgSpan(key: string): string {
  return `<span data-pg-text="${key}" data-i18n-skip>${esc(tPgEn(key))}</span>`;
}
function pgLeafTag(tag: string, cls: string, key: string, attrs = ''): string {
  return `<${tag} class="${cls}"${attrs ? ' ' + attrs : ''} data-pg-text="${key}" data-i18n-skip>${esc(tPgEn(key))}</${tag}>`;
}

function pgNav(isHome: boolean, playHref: string): string {
  const searchBtn = isHome
    ? `<button type="button" class="icon-btn js-focus-search" aria-label="Search math games" title="Search math games"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></button>`
    : '';
  return `<header class="nav-dock">
    <nav class="top-pill" aria-label="Main navigation">
      <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
        <a class="brand" href="https://duelfolk.com/" aria-label="DuelFolk home">
          <img class="brand-mark" src="/playground-assets/duelfolk-mark.svg" alt="" width="34" height="34" />
          <span class="brand-word">duelf<span class="bw-blue">o</span>lk</span>
        </a>
        <a class="brand-cat" href="/">Math</a>
      </div>
      <div class="nav-links cat-nav">
        <a href="https://duelfolk.com/board/"><span class="cat-nav-dot" style="background:#14b8a6"></span><span data-pg-text="cat_board" data-i18n-skip>Board</span></a><a class="is-active" aria-current="page" href="/"><span class="cat-nav-dot" style="background:#f59e0b"></span><span data-pg-text="cat_math" data-i18n-skip>Math</span></a><a href="https://duelfolk.com/memory/"><span class="cat-nav-dot" style="background:#8b5cf6"></span><span data-pg-text="cat_memory" data-i18n-skip>Memory</span></a><a href="https://duelfolk.com/quiz/"><span class="cat-nav-dot" style="background:#ec4899"></span><span data-pg-text="cat_quiz" data-i18n-skip>Quiz</span></a>
      </div>
      <div class="nav-actions">
        ${searchBtn}
        <button type="button" class="icon-btn js-random" aria-label="Open a random math game" title="Open a random math game"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1" fill="currentColor"/></svg></button>
        <div id="lang-switcher"></div>
        <a class="pg-play-cta" href="${playHref}">${bi('mp.play_now')}</a>
      </div>
    </nav>
  </header>`;
}

function zoneHead(badgeCls: string, badgeSvg: string, titleHtml: string, subHtml: string, rightHtml = ''): string {
  return `<div class="zone-head">
    <div class="zh-left">
      <span class="zh-badge ${badgeCls}" aria-hidden="true">${badgeSvg}</span>
      <div><h2 class="zone-title">${titleHtml}</h2><p class="zone-sub">${subHtml}</p></div>
    </div>
    ${rightHtml ? `<div class="zone-head-right">${rightHtml}</div>` : ''}
  </div>`;
}

const RAIL_PREV = `<button type="button" class="rail-btn" data-rail-target="partyRail" data-dir="prev" aria-label="Scroll left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>`;
const RAIL_NEXT = `<button type="button" class="rail-btn" data-rail-target="partyRail" data-dir="next" aria-label="Scroll right"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`;
const BADGE_BOLT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/></svg>`;
const BADGE_CAL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>`;
const BADGE_GRID = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9h17M3.5 15h17M9 3.5v17M15 3.5v17"/></svg>`;
const BADGE_SWORDS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8a3.2 3.2 0 0 1 1.9 5.8L15.2 14H8.8l1.3-5.4A3.2 3.2 0 0 1 12 2.8z"/><path d="M7 17.5h10M8.8 14l-1.5 3.5h9.4L15.2 14"/></svg>`;
const ICO_CAL_LG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 15l3 3 5-5"/></svg>`;
const ICO_PRINT_LG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="10" rx="3"/><path d="M7 14h10v7H7z"/></svg>`;
const ICO_USER_LG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4.5"/><path d="M4 20c1.6-4.2 4.5-6 8-6s6.4 1.8 8 6"/></svg>`;
const ICO_COIN_LG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/></svg>`;

function buildHomeMain(): string {
  const mosaicSlugs: Slug[] = ['24-game', 'sudoku', 'sudoku-4x4', 'equation-pyramid'];
  const mosaic = mosaicSlugs.map((s) => `<a class="mm-card" href="/games/${s}/lobby/">
    <img src="/playground-assets/games/${s}.svg" alt="${esc(tEn(NAV_KEY[s]))}" />
    <span class="mm-cap"><span data-i18n="${NAV_KEY[s]}">${esc(tEn(NAV_KEY[s]))}</span><small data-pg-text="free_noreg" data-i18n-skip>${esc(tPgEn('free_noreg'))}</small></span>
    <span class="mm-play">${ICO_PLAY}</span>
  </a>`).join('');

  const railCards = SLUGS.map((s) => `<a class="rail-card" href="/games/${s}/lobby/">
    <img src="/playground-assets/games/${s}.svg" alt="${esc(tEn(NAV_KEY[s]))}" />
    <span class="tile-pill pill-1v1">${s.indexOf('sudoku') === 0 ? 'Sudoku' : 'Math'}</span>
    <span class="card-cap"><span data-i18n="${NAV_KEY[s]}">${esc(tEn(NAV_KEY[s]))}</span><small data-pg-text="open_lobby" data-i18n-skip>${esc(tPgEn('open_lobby'))}</small></span>
  </a>`).join('');

  const tiles = SLUGS.map((s) => {
    return `<a class="game-tile" href="/games/${s}/lobby/" data-tags="${TAGS[s]}" data-kw="${esc(KW[s])}">
      <img src="/playground-assets/games/${s}.svg" alt="${esc(tEn(NAV_KEY[s]))}" width="220" height="220" />
      <span class="tile-pill pill-1v1">Free</span>
      <span class="card-cap"><span data-i18n="${NAV_KEY[s]}">${esc(tEn(NAV_KEY[s]))}</span><small>Math Playground</small></span>
    </a>`;
  }).join('');

  const stepPairs: [string, string][] = [['step1_t', 'step1_b'], ['step2_t', 'step2_b'], ['step3_t', 'step3_b']];
  const stepsHtml = stepPairs.map(([t, b], i) => `<div class="step-card"><span class="step-num">${i + 1}</span><div><h3 data-pg-text="${t}" data-i18n-skip>${esc(tPgEn(t))}</h3><p data-pg-text="${b}" data-i18n-skip>${esc(tPgEn(b))}</p></div></div>`).join('');

  const hubs: [string, string, string, string, string][] = [
    ['/daily/', 'hub-card-sun', ICO_CAL_LG, 'hub_daily_t', 'hub_daily_b'],
    ['/worksheets/', 'hub-card-sky', ICO_PRINT_LG, 'hub_ws_t', 'hub_ws_b'],
    ['/me/', 'hub-card-mint', ICO_USER_LG, 'hub_me_t', 'hub_me_b'],
    ['/shop/', 'hub-card-violet', ICO_COIN_LG, 'hub_shop_t', 'hub_shop_b'],
  ];
  const hubHtml = hubs.map(([href, cls, icon, tk, bk]) => `<a class="pg-hub-tile ${cls}" href="${href}">
    <span class="pg-hub-ico" aria-hidden="true">${icon}</span>
    <h3 data-pg-text="${tk}" data-i18n-skip>${esc(tPgEn(tk))}</h3>
    <p data-pg-text="${bk}" data-i18n-skip>${esc(tPgEn(bk))}</p>
    <span class="pg-hub-go" data-pg-text="open_hub" data-i18n-skip>${esc(tPgEn('open_hub'))}</span>
  </a>`).join('');

  const pointKeys = ['point_1', 'point_2', 'point_3'];

  return `<main class="pg-main">
    <section class="zone zone-mint">
      <div class="zone-inner">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="https://duelfolk.com/">DuelFolk</a><span class="crumb-sep">/</span><span>Math</span></nav>
        <div class="hero-split">
          <div>
            <div class="live-row"><span class="live-pill"><span class="live-dot"></span>${pgSpan('hero_badge')}</span></div>
            <h1 class="hero-title"><span data-pg-text="home_h1_a" data-i18n-skip>${esc(tPgEn('home_h1_a'))}</span><br /><span class="hl" data-pg-text="home_h1_b" data-i18n-skip>${esc(tPgEn('home_h1_b'))}</span></h1>
            <p class="hero-sub" data-pg-text="home_sub" data-i18n-skip>${esc(tPgEn('home_sub'))}</p>
            <div class="btn-row" style="margin-top:24px">
              <a class="btn-toy btn-sky" href="/games/24-game/lobby/">${ICO_PLAY}${pgSpan('play_math')}</a>
              <a class="btn-toy btn-white" href="#all-games">${ICO_GRID}${pgSpan('browse_all')}</a>
            </div>
            <div class="trust-line" style="margin-top:20px">${pgSpan('trust_1')}${pgSpan('trust_2')}${pgSpan('trust_3')}</div>
          </div>
          <div class="mini-mosaic" aria-label="Featured math games">${mosaic}</div>
        </div>
        <div class="cat-points">
          ${pointKeys.map((k) => `<div class="cat-point"><span class="cat-point-check" aria-hidden="true">✓</span>${pgSpan(k)}</div>`).join('')}
        </div>
      </div>
    </section>

    <section class="zone zone-pink slant-top-r">
      <div class="zone-inner">
        ${zoneHead('badge-pink', BADGE_BOLT, pgSpan('rail_h2'), pgSpan('rail_sub'), `<span class="count-chip">5 ${pgSpan('games_unit')}</span>${RAIL_PREV}${RAIL_NEXT}`)}
        <div class="rail-wrap"><div class="rail" id="partyRail">${railCards}</div></div>
        <div class="steps-grid" style="margin-top:26px">${stepsHtml}</div>
      </div>
    </section>

    <section class="zone zone-yellow slant-top-l">
      <div class="zone-inner">
        ${zoneHead('', BADGE_CAL, pgSpan('hub_h2'), pgSpan('hub_sub'))}
        <div class="pg-hub-grid">${hubHtml}</div>
      </div>
    </section>

    <section class="zone zone-ice slant-top-r" id="all-games">
      <div class="zone-inner">
        ${zoneHead('badge-blue', BADGE_GRID, pgSpan('dir_title'), pgSpan('dir_sub'), `<span class="count-chip"><b>5</b> ${pgSpan('games_unit')}</span>`)}
        <div class="dir-toolbar">
          <div class="filter-tabs" role="tablist" aria-label="Math games">
            <button type="button" role="tab" class="ftab" data-filter="all" aria-selected="true">${pgSpan('filter_all')}<span class="ft-num">5</span></button>
            <button type="button" role="tab" class="ftab" data-filter="numbers" aria-selected="false">${pgSpan('filter_numbers')}<span class="ft-num">2</span></button>
            <button type="button" role="tab" class="ftab" data-filter="sudoku" aria-selected="false">${pgSpan('filter_sudoku')}<span class="ft-num">3</span></button>
            <button type="button" role="tab" class="ftab" data-filter="battle" aria-selected="false">${pgSpan('filter_battle')}<span class="ft-num">5</span></button>
          </div>
          <label class="search-pill">
            <span class="sr-only" data-pg-text="search_aria" data-i18n-skip>${esc(tPgEn('search_aria'))}</span>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
            <input id="pgSearchInput" type="search" data-pg-ph="search_ph" data-i18n-skip placeholder="${esc(tPgEn('search_ph'))}" autocomplete="off" />
          </label>
        </div>
        <div class="all-grid" id="pgAllGamesGrid">${tiles}</div>
        <div class="empty-state" id="pgEmptyState" style="display:none">
          <h3 data-pg-text="empty_t" data-i18n-skip>${esc(tPgEn('empty_t'))}</h3>
          <p data-pg-text="empty_p" data-i18n-skip>${esc(tPgEn('empty_p'))}</p>
          ${pgLeafTag('button', 'btn-toy btn-sun', 'reset_filters', 'type="button" id="pgResetFilters"')}
        </div>
        <div class="other-cats-bar">
          <b data-pg-text="other_cat_t" data-i18n-skip>${esc(tPgEn('other_cat_t'))}</b>
          <div class="arena-links">
            <a class="arena-chip" href="https://duelfolk.com/board/"><span class="dot" style="background:#14b8a6"></span><span data-pg-text="cat_board" data-i18n-skip>Board</span></a>
            <a class="arena-chip" href="https://duelfolk.com/memory/"><span class="dot" style="background:#8b5cf6"></span><span data-pg-text="cat_memory" data-i18n-skip>Memory</span></a>
            <a class="arena-chip" href="https://duelfolk.com/quiz/"><span class="dot" style="background:#ec4899"></span><span data-pg-text="cat_quiz" data-i18n-skip>Quiz</span></a>
          </div>
        </div>
      </div>
    </section>
  </main>`;
}

const PG_ZH_HOME: Record<string, string> = {
  cat_board: '桌游', cat_math: '数学', cat_memory: '记忆', cat_quiz: '问答',
  "home_h1_a": "数字与逻辑，",
  "home_h1_b": "越玩越上头。",
  "home_sub": "五款轻快数学与逻辑游戏装进阳光游乐场：挑战计时、完成每日谜题，或用 6 位房码和好友实时对战。",
  "hero_badge": "5 款数学游戏 · 浏览器免费畅玩",
  "play_math": "开玩 24 点",
  "browse_all": "浏览全部 5 款游戏",
  "trust_1": "永久免费",
  "trust_2": "无需下载注册",
  "trust_3": "手机平板电脑都能玩",
  "point_1": "每日谜题与连击",
  "point_2": "6 位房码好友房",
  "point_3": "可打印数学练习纸",
  "free_noreg": "免费 · 免注册",
  "rail_h2": "五种方式锻炼脑力",
  "rail_sub": "点进游戏大厅任选模式：单人练习、每日挑战、限时冲刺与好友对战。",
  "open_lobby": "进入大厅 →",
  "step1_t": "选游戏与模式",
  "step1_b": "从 24 点比拼，到 9×9 大数独和轻量 4×4 小棋盘。",
  "step2_t": "单人解题或实时对战",
  "step2_b": "按自己节奏慢慢算，也可以拉好友进实时房间一较高下。",
  "step3_t": "刷新最佳成绩",
  "step3_b": "记录每日连击、本机最佳成绩与全球每日榜排名。",
  "hub_h2": "每日仪式与脑力健身房",
  "hub_sub": "四个真实可用的工具，让数学手感天天在线。",
  "hub_daily_t": "每日挑战",
  "hub_daily_b": "五款游戏每天五组新题，保持你的连续打卡纪录。",
  "hub_ws_t": "练习纸生成器",
  "hub_ws_b": "一键生成 24 点、数独与等式金字塔可打印练习纸。",
  "hub_me_t": "我的旅程",
  "hub_me_b": "查看本机游玩日历、连击、徽章与游戏足迹。",
  "hub_shop_t": "金币商店",
  "hub_shop_b": "用赢得的金币兑换头像、表情反应与游戏道具。",
  "open_hub": "打开 →",
  "dir_title": "找到你的数学游戏",
  "dir_sub": "每张封面都通往对应游戏大厅——五款游戏全部正式上线、完全免费。",
  "filter_all": "全部游戏",
  "filter_numbers": "数字与算式",
  "filter_sudoku": "数独棋盘",
  "filter_battle": "好友对战",
  "search_ph": "搜索数学游戏…（如 24、数独、sudoku）",
  "empty_t": "没有找到匹配的数学游戏",
  "empty_p": "换个关键词试试，或重置筛选查看全部 5 款游戏。",
  "reset_filters": "重置筛选",
  "other_cat_t": "想换个口味？",
  "games_unit": "款游戏",
  "lobby_eyebrow": "数学游乐场 · 免费畅玩",
  "quick_play": "快速开玩",
  "all_modes": "全部模式",
  "lobby_float_a": "单人与好友模式",
  "free_noreg_2": "免费",
  "choose_duel": "选择游戏模式",
  "choose_duel_sub": "点击卡片选中模式，再从下方启动条开始游戏。",
  "diff_h": "选择难度",
  "start_cta": "开始游戏",
  "lb_title": "每日榜与你的最佳纪录",
  "room_explore_t": "延续你的连击",
  "room_explore_p": "直接挑战今日五题合集，或打印练习纸随时离线刷题。",
  "chip_solo": "自由练习 · 不限速",
  "chip_daily": "固定种子 · 每日榜",
  "chip_friend": "邀请链接 · 房码加入",
  "chip_timed": "计时挑战 · 拼手速",
  "chip_random": "随机匹配 · 即刻开局",
  "chip_race": "实时竞速 · 快者胜",
  "search_aria": "搜索数学游戏",
  "random_aria": "随机打开一款数学游戏"
};

/**
 * /zh/ 独立静态中文首页：在 Playground home 结构之上做构建期中文预渲染。
 * 与运行时 public/js/playground-shell.js 的 DICT.zh、i18n zh.json 保持一致，
 * 无 JS / 首屏 / 爬虫直接读到中文；运行时脚本加载后继续按中文接管，不会闪回英文。
 */
function localizeZhHome(html: string): string {
  // 1. data-pg-text 文案与 placeholder
  let out = html.replace(/(<([a-zA-Z0-9]+)\b[^>]*\bdata-pg-text="([^"]+)"[^>]*>)([\s\S]*?)(<\/\2>)/g,
    (full, open: string, _tag: string, key: string, _inner: string, close: string) => {
      const zh = PG_ZH_HOME[key];
      return zh ? open + esc(zh) + close : full;
    });
  out = out.replace(/(<input\b[^>]*\bdata-pg-ph="([^"]+)"[^>]*>)/g, (m, _g, key: string) => {
    const zh = PG_ZH_HOME[key];
    return zh ? m.replace(/placeholder="[^"]*"/, 'placeholder="' + esc(zh) + '"') : m;
  });

  // 2. data-i18n 绑定文案（NAV_KEY、mp.play_now 等）
  out = out.replace(/(<([a-zA-Z0-9]+)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>)([\s\S]*?)(<\/\2>)/g,
    (full, open: string, _tag: string, key: string, _inner: string, close: string) => {
      if (open.indexOf('data-i18n-skip') !== -1) return full;
      const zh = tZh(key);
      return zh && zh !== key ? open + esc(zh) + close : full;
    });

  // 3. 游戏封面 alt 同步中文名
  out = out.replace(/alt="([^"]*)"(\s+width="220")/g, (m, alt: string, tail: string) => {
    for (const slug of SLUGS) {
      if (alt === tEn(NAV_KEY[slug])) return 'alt="' + esc(tZh(NAV_KEY[slug])) + '"' + tail;
    }
    return m;
  });
  out = out.replace(/alt="([^"]*)"/g, (m, alt: string) => {
    for (const slug of SLUGS) {
      if (alt === tEn(NAV_KEY[slug])) return 'alt="' + esc(tZh(NAV_KEY[slug])) + '"';
    }
    return m;
  });

  // 4. 站内链接：Math 导航指回 /zh/，游戏与 Hub 链接带 ?lang=zh 保证跳转即中文
  out = out.replace('<a class="brand-cat" href="/">Math</a>', '<a class="brand-cat" href="/zh/">Math</a>');
  out = out.replace('<a class="is-active" aria-current="page" href="/">', '<a class="is-active" aria-current="page" href="/zh/">');
  out = out.replace(/href="\/(games\/[^"]*|daily\/?|worksheets\/?|me\/?|shop\/?)"/g, (m, p: string) => {
    const cleanPath = '/' + p;
    if (/[?&]lang=/.test(cleanPath)) return m;
    return 'href="' + cleanPath + (cleanPath.indexOf('?') !== -1 ? '&' : '?') + 'lang=zh"';
  });
  return out;
}

function cleanRoomBtn(outer: string, extraClass = 'btn-toy'): string {
  const n = createDoc(outer).extractAt(0);
  let ot = n.openTag;
  if (/\sclass\s*=/.test(ot)) ot = ot.replace(/\sclass\s*=\s*("[^"]*"|'[^']*')/i, ` class="${extraClass}"`);
  else ot = ot.replace(/^<([a-zA-Z0-9:-]+)/, `<$1 class="${extraClass}"`);
  return setOpenTag(outer, ot);
}


function findOpenTagsRaw(src: string, tag: string, pred: (openTag: string) => boolean): NodeInfo[] {
  const doc = createDoc(src);
  const out: NodeInfo[] = [];
  const re = tag === '*'
    ? /<([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>/gi
    : new RegExp('<' + tag + '\\b[^>]*>', 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[0].endsWith('/>')) continue;
    if (pred(m[0])) out.push(doc.extractAt(m.index));
  }
  return out;
}

function rawById(src: string, id: string): NodeInfo | null {
  const arr = findOpenTagsRaw(src, '*', (ot) => getAttr(ot, 'id') === id);
  return arr.length ? arr[0] : null;
}

function rawByClass(src: string, cls: string, tag = '*'): NodeInfo[] {
  return findOpenTagsRaw(src, tag, (ot) => hasClass(ot, cls));
}

function closeOuter(node: NodeInfo, newOpenTag: string): string {
  return newOpenTag + node.inner + (node.closeTag || '</' + node.tag + '>');
}

function firstChildWithAttr(src: string, attr: string): NodeInfo | null {
  const arr = findOpenTagsRaw(src, '*', (ot) => getAttr(ot, attr) !== null);
  return arr.length ? arr[0] : null;
}

function buildLobbyMain(slug: Slug, origMain: string): string {
  const h1Node = findOpenTagsRaw(origMain, 'h1', () => true)[0];
  const h1Html = h1Node
    ? setOpenTag(h1Node.outer, setClass(h1Node.openTag, 'hero-title'))
    : `<h1 class="hero-title">${esc(tEn(NAV_KEY[slug]))}</h1>`;
  const subNode = findOpenTagsRaw(origMain, 'p', (ot) => hasClass(ot, 'sub'))[0];
  const subHtml = subNode
    ? setOpenTag(subNode.outer, setClass(subNode.openTag, 'hero-sub'))
    : '';

  const chipsWrap = rawByClass(origMain, 'chips')[0];
  const chipTags: string[] = [];
  if (chipsWrap) {
    const chipNodes = rawByClass(chipsWrap.inner, 'chip');
    for (const ch of chipNodes.slice(0, 5)) {
      const k = getAttr(ch.openTag, 'data-i18n');
      const label = firstChildWithAttr(ch.inner, 'data-i18n');
      const key = k || (label ? getAttr(label.openTag, 'data-i18n') : null);
      if (key) chipTags.push(`<span class="pg-tag"><i></i><span data-i18n="${key}">${esc(tEn(key))}</span></span>`);
    }
  }
  const tagRow = chipTags.length ? `<div class="pg-tag-row">${chipTags.join('')}</div>` : '';

  const modeLinks = findOpenTagsRaw(origMain, 'a', (ot) => getAttr(ot, 'data-mode') !== null && hasClass(ot, 'mode'));
  const cards: { mode: string; href: string; st: ModeStyle; titleHtml: string }[] = [];
  const seenModes = new Set<string>();
  modeLinks.forEach((a) => {
    const mode = getAttr(a.openTag, 'data-mode') || 'solo';
    if (seenModes.has(mode)) return;
    seenModes.add(mode);
    const href = getAttr(a.openTag, 'href') || `/games/${slug}/?mode=${encodeURIComponent(mode)}`;
    const st = MODE_STYLES[mode] || MODE_STYLES.solo;
    const mt = rawByClass(a.inner, 'mt')[0];
    let k: string | null = null;
    let inner = '';
    if (mt && getAttr(mt.openTag, 'data-i18n') !== null) {
      k = getAttr(mt.openTag, 'data-i18n');
      inner = mt.inner.trim();
    } else {
      const label = mt ? firstChildWithAttr(mt.inner, 'data-i18n') : null;
      const label2 = label || firstChildWithAttr(a.inner, 'data-i18n');
      if (label2) {
        k = getAttr(label2.openTag, 'data-i18n');
        inner = label2.inner.trim();
      }
    }
    const titleSpan = k
      ? `<span class="mc-name" data-i18n="${k}">${inner || esc(tEn(k))}</span>`
      : `<span class="mc-name">${esc(mt ? mt.inner.replace(/<[^>]+>/g, '').trim() : mode)}</span>`;
    cards.push({ mode, href, st, titleHtml: titleSpan });
  });

  let selIdx = cards.findIndex((c) => c.mode === 'solo');
  if (selIdx < 0) selIdx = cards.findIndex((c) => c.mode !== 'daily');
  if (selIdx < 0) selIdx = 0;
  const sel = cards[selIdx] || { mode: 'solo', href: `/games/${slug}/`, st: MODE_STYLES.solo, titleHtml: esc(tEn(NAV_KEY[slug])) };

  const cardsHtml = cards.map((c, i) => {
    const origCard = modeLinks.filter((a) => (getAttr(a.openTag, 'data-mode') || '') === c.mode)[0];
    let tagHtml = '';
    if (origCard) {
      const tn = rawById(origCard.inner, 'dailyTag');
      if (tn) {
        let o = addClass(tn.openTag, 'pg-done-tag');
        if (!/\shidden(?:\s|>|=)/i.test(o)) o = o.replace(/>$/, ' hidden>');
        tagHtml = setOpenTag(tn.outer, o);
      }
    }
    return `<a class="mode-card mode${i === selIdx ? ' is-selected' : ''}" href="${c.href}" data-mode="${esc(c.mode)}" data-color="${c.st.color}">
    <span class="mc-check">${ICO_CHECK_CIRCLE}</span>
    <span class="mc-stage ${c.st.stage}">${c.st.art}</span>
    <span class="mc-body">
      <span class="mc-title-row">${c.titleHtml}${tagHtml}</span>
      <span class="mc-chip"><i style="background:${c.st.dot}"></i><span data-pg-text="${c.st.chip}" data-i18n-skip>${esc(tPgEn(c.st.chip))}</span></span>
    </span>
  </a>`;
  }).join('');

  const quickPlayHref = (cards.find((c) => c.mode === 'solo') || sel).href;

  const diffNode = rawById(origMain, 'lobbyDiff');
  const diffHtml = diffNode
    ? `<div class="pg-diff-card"><div class="pg-diff-head" data-pg-text="diff_h" data-i18n-skip>${esc(tPgEn('diff_h'))}</div>${closeOuter(diffNode, setClass(diffNode.openTag, 'arb-diff pg-diff-row'))}</div>`
    : '';

  const lbNode = rawById(origMain, 'boardRows') || rawById(origMain, 'bestRows');
  const lbId = lbNode && getAttr(lbNode.openTag, 'id') === 'bestRows' ? 'bestRows' : 'boardRows';
  const rankRowsHtml = lbNode
    ? `<div id="${lbId}" class="pg-rank-rows" aria-live="polite"><p class="pg-note" data-i18n="ml.loading">${esc(tEn('ml.loading'))}</p></div>`
    : '';
  const bpNode = rawById(origMain, 'boardPlay');
  const bpHref = bpNode ? (getAttr(bpNode.openTag, 'href') || '/daily/') : '/daily/';
  const bpKey = bpNode ? getAttr(bpNode.openTag, 'data-i18n') : null;
  const bpInner = bpNode ? (bpNode.inner || '').replace(/<[^>]+>/g, '').trim() : '';
  const bpHtml = bpNode && bpNode.tag === 'a'
    ? `<a class="btn-toy btn-white pg-board-cta" href="${bpHref}" id="boardPlay"${bpKey ? ` data-i18n="${bpKey}"` : ''}>${esc(bpInner || tEn('mp.play_now'))}</a>`
    : '';

  const hasRoom = Boolean(rawById(origMain, 'roomInput') || rawById(origMain, 'createRoom') || rawById(origMain, 'joinRoom'));
  let rightCard = '';
  if (hasRoom) {
    const roomInputHtml = rawById(origMain, 'roomInput')
      ? setOpenTag(rawById(origMain, 'roomInput')!.outer, setClass(rawById(origMain, 'roomInput')!.openTag, 'code-input'))
      : '';
    const createNode = rawById(origMain, 'createRoom');
    const joinNode = rawById(origMain, 'joinRoom');
    const createBtnHtml = createNode ? cleanRoomBtn(createNode.outer) : '';
    const joinBtnHtml = joinNode ? cleanRoomBtn(joinNode.outer) : '';
    const errNode = rawById(origMain, 'roomErr');
    const errHtml = errNode ? setOpenTag(errNode.outer, setClass(errNode.openTag, 'pg-err')) : `<p class="pg-err" id="roomErr" role="alert"></p>`;
    rightCard = `<div class="join-card">
      <div class="card-h"><span class="ch-title" data-i18n="ml.room_title">${esc(tEn('ml.room_title'))}</span></div>
      <p class="pg-note" data-i18n="ml.room_note">${esc(tEn('ml.room_note'))}</p>
      <span class="pg-field-label" data-i18n="ml.room_label">${esc(tEn('ml.room_label'))}</span>
      ${roomInputHtml}
      <div class="pg-room-btns">${createBtnHtml}${joinBtnHtml}</div>
      ${errHtml}
    </div>`;
  } else {
    rightCard = `<div class="join-card">
      <div class="card-h"><span class="ch-title" data-pg-text="room_explore_t" data-i18n-skip>${esc(tPgEn('room_explore_t'))}</span></div>
      <p class="pg-note" data-pg-text="room_explore_p" data-i18n-skip>${esc(tPgEn('room_explore_p'))}</p>
      <div class="pg-explore-links">
        <a class="btn-toy btn-sun" href="/daily/">${ICO_CAL_LG}${bi('math_home.nav_daily')}</a>
        <a class="btn-toy btn-white" href="/worksheets/">${ICO_GRID}${bi('math_home.f_worksheets')}</a>
      </div>
    </div>`;
  }

  const stepNodes = rawByClass(origMain, 'step', 'div');
  const stepsHtml = stepNodes.length ? `<div class="pg-subblock">
    <div class="pg-subblock-head"><h3 data-i18n="mp.how_to_play">${esc(tEn('mp.how_to_play'))}</h3></div>
    <div class="pg-steps-grid">
      ${stepNodes.slice(0, 4).map((sn, i) => {
        const tn = findOpenTagsRaw(sn.inner, 'b', () => true)[0];
        const bn = findOpenTagsRaw(sn.inner, 'span', (ot) => !hasClass(ot, 'sn'))[0] || tn;
        if (!tn || !bn) return '';
        const kt = getAttr(tn.openTag, 'data-i18n');
        const kb = getAttr(bn.openTag, 'data-i18n');
        const ta = kt ? ` data-i18n="${kt}"` : '';
        const ba = kb ? ` data-i18n="${kb}"` : '';
        return `<div class="pg-step"><span class="step-num">${i + 1}</span><h4${ta}>${tn.inner}</h4><p${ba}>${bn.inner}</p></div>`;
      }).join('')}
    </div>
  </div>` : '';

  const ladderTitle = rawByClass(origMain, 'ladder-title')[0];
  const tiersNode = rawByClass(origMain, 'tiers')[0];
  const ladderHtml = tiersNode ? `<div class="pg-ladder-card">
    <div class="pg-ladder-head">
      ${ladderTitle ? setClassKeepData(ladderTitle.outer, 'pg-lt') : `<b>${esc(tEn(NAV_KEY[slug]))}</b>`}
      <span data-pg-text="lb_title" data-i18n-skip>${esc(tPgEn('lb_title'))}</span>
    </div>
    <div class="tiers">${tiersNode.inner}</div>
  </div>` : '';

  const quickLinks = `<div class="pg-quick-links">
    <a href="/daily/"><span class="ql-dot" style="background:#f59e0b"></span>${bi('math_home.nav_daily')}</a>
    <a href="/worksheets/"><span class="ql-dot" style="background:#0074e0"></span>${bi('math_home.f_worksheets')}</a>
    <a href="/me/"><span class="ql-dot" style="background:#ec4899"></span>${pgSpan('hub_me_t')}</a>
  </div>`;

  const gridCls = cards.length <= 4 ? 'mode-grid mc-grid-3 mc-grid-narrow' : 'mode-grid';
  const gridStyle = cards.length <= 4 ? ` style="--mc-cols:${Math.max(1, cards.length)}"` : ' style="--mc-cols:3"';

  return `<main class="pg-main">
    <section class="zone zone-mint">
      <div class="zone-inner">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Math</a><span class="crumb-sep">/</span>${bi(NAV_KEY[slug])}</nav>
        <div class="hero-split">
          <div>
            <div class="eyebrow-pill"><span class="eyebrow-dot" style="background:#f59e0b"></span>${pgSpan('lobby_eyebrow')}</div>
            ${h1Html}
            ${subHtml}
            ${tagRow}
            <div class="btn-row" style="margin-top:24px">
              <a class="btn-toy btn-sky" href="${quickPlayHref}">${ICO_BOLT}${pgSpan('quick_play')}</a>
              <a class="btn-toy btn-white" href="#modes">${ICO_GRID}${pgSpan('all_modes')}</a>
            </div>
            ${quickLinks}
          </div>
          <div class="lobby-showcase">
            <div class="ls-float-a"><span class="live-dot"></span>${pgSpan('lobby_float_a')}</div>
            <div class="ls-main"><img src="/playground-assets/games/${slug}.svg" alt="${esc(tEn(NAV_KEY[slug]))}" /></div>
            <div class="ls-float-b" data-pg-text="free_noreg" data-i18n-skip>${esc(tPgEn('free_noreg'))}</div>
          </div>
        </div>
      </div>
    </section>

    <section class="zone zone-pink slant-top-r" id="modes">
      <div class="zone-inner">
        ${zoneHead('badge-pink', BADGE_SWORDS, pgSpan('choose_duel'), pgSpan('choose_duel_sub'), `<span class="count-chip">${pgSpan('all_modes')}</span>`)}
        <div class="${gridCls}" id="modeGrid"${gridStyle}>${cardsHtml}</div>
        ${diffHtml}
        <div class="start-bar">
          <div class="sb-left">
            <span class="sb-swatch" id="pgStartSwatch" style="background:${sel.st.color}"></span>
            <div><b id="pgStartName">${sel.titleHtml.replace(/^<span class="mc-name"[^>]*>|<\/span>$/g, '')}</b><span id="pgStartChip" data-pg-text="${sel.st.chip}" data-i18n-skip>${esc(tPgEn(sel.st.chip))}</span></div>
          </div>
          <a class="btn-toy btn-sky" id="pgLobbyStartBtn" href="${sel.href}" data-mode="${esc(sel.mode)}">${ICO_PLAY}${pgSpan('start_cta')}</a>
        </div>
      </div>
    </section>

    <section class="zone zone-ice slant-top-l">
      <div class="zone-inner">
        <div class="lobby-bottom-grid">
          <div class="lb-card">
            <div class="card-h"><span class="ch-title" data-pg-text="lb_title" data-i18n-skip>${esc(tPgEn('lb_title'))}</span></div>
            ${rankRowsHtml || `<p class="pg-note" data-pg-text="free_noreg" data-i18n-skip>${esc(tPgEn('free_noreg'))}</p>`}
            ${bpHtml}
          </div>
          ${rightCard}
        </div>
        ${stepsHtml}
        ${ladderHtml}
      </div>
    </section>
  </main>`;
}

function setClassKeepData(outer: string, cls: string): string {
  return setOpenTag(outer, setClass(createDoc(outer).extractAt(0).openTag, cls));
}

/* ---------------- Body shell assembly ---------------- */
function stripOldLangSwitcher(s: string): string {
  return s
    .replace(/\sid="lang-switcher"/gi, ' data-pg-old-lsw="1"')
    .replace(/\sdata-lang-switcher(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
}

function isLegacyChrome(n: NodeInfo): boolean {
  if (n.tag === 'aside' && (getAttr(n.openTag, 'id') === 'sidebar' || hasClass(n.openTag, 'sidebar'))) return true;
  if (n.tag === 'div' && hasClass(n.openTag, 'topbar')) return true;
  if (n.tag === 'div' && getAttr(n.openTag, 'id') === 'overlay') return true;
  if (n.tag === 'header' && (hasClass(n.openTag, 'dh-top') || hasClass(n.openTag, 'topbar'))) return true;
  return false;
}

function buildFooterFallback(): string {
  return `<footer class="site-footer pg-footer-candy"><div class="wrap">
    <div class="sf-title">DuelFolk · Math Playground</div>
    <div class="sf-links"><a href="https://duelfolk.com/">DuelFolk</a><a href="/about/">About</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a></div>
  </div></footer>`;
}

function transformPortalBody(html: string, mode: 'home' | 'lobby' | 'content', slug: Slug | null, ctx?: HtmlCtxLike): string {
  const doc = createDoc(html);
  const bodyM = /<body\b[^>]*>/i.exec(html);
  if (!bodyM || bodyM.index === undefined) return html;
  const bodyStart = bodyM.index;
  const bodyOpenEnd = bodyStart + bodyM[0].length;
  const bodyCloseStart = html.toLowerCase().lastIndexOf('</body>');
  if (bodyCloseStart < bodyOpenEnd) return html;

  const parts = doc.topLevel(bodyOpenEnd, bodyCloseStart);
  const mainPart = parts.find((p) => p.kind === 'element' && p.node && p.node.tag === 'main');
  const footerPart = parts.find((p) => p.kind === 'element' && p.node && p.node.tag === 'footer');
  const homeV2Part = parts.find((p) => p.kind === 'element' && p.node && getAttr(p.node.openTag, 'id') === 'home-v2');
  const wsHeaderPart = parts.find((p) => p.kind === 'element' && p.node && p.node.tag === 'header' && hasClass(p.node.openTag, 'ws-top'));

  const origMain = mainPart && mainPart.node ? mainPart.node.outer : '';
  const origFooter = footerPart && footerPart.node ? cleanMainClass(footerPart.node.outer) : '';

  let newMain: string;
  if (mode === 'home') newMain = buildHomeMain();
  else if (mode === 'lobby' && slug) newMain = buildLobbyMain(slug, origMain);
  else newMain = origMain
    ? setOpenTag(origMain, addClass(createDoc(origMain).extractAt(0).openTag, 'pg-hub-main'))
    : '';

  const legacyNodes: string[] = [];
  let rebuiltMiddle = '';
  let mainInserted = false;

  for (const part of parts) {
    if (part.kind === 'raw') {
      rebuiltMiddle += part.raw;
      continue;
    }
    const n = part.node!;
    if (mode === 'home' && n === (homeV2Part && homeV2Part.node)) {
      rebuiltMiddle += '\n' + newMain + '\n';
      mainInserted = true;
      continue;
    }
    if (mode === 'content' && wsHeaderPart && n === wsHeaderPart.node) {
      rebuiltMiddle += '\n' + setOpenTag(stripOldLangSwitcher(n.outer), addClass(createDoc(n.outer).extractAt(0).openTag, 'pg-ws-top')) + '\n';
      continue;
    }
    if (isLegacyChrome(n)) {
      legacyNodes.push(stripOldLangSwitcher(n.outer));
      continue;
    }
    if (n.tag === 'main') {
      rebuiltMiddle += '\n' + newMain + '\n';
      mainInserted = true;
      continue;
    }
    if (n.tag === 'footer') {
      rebuiltMiddle += '\n' + (origFooter || buildFooterFallback()) + '\n';
      continue;
    }
    // hide any top-level svg symbol sprite only visually if needed — keep sprites functional for lobby.ts/icons
    rebuiltMiddle += stripOldLangSwitcher(part.raw);
  }
  if (!mainInserted) rebuiltMiddle = newMain + rebuiltMiddle;

  // Ensure a footer exists on lobby pages
  if (mode === 'lobby' && !footerPart) {
    rebuiltMiddle = rebuiltMiddle.replace('</main>', '</main>\n' + buildFooterFallback());
  }

  const legacyInner = legacyNodes.join('\n');
  const origBodyTag = bodyM[0];
  let newBodyTag: string;
  if (mode === 'home') newBodyTag = setClass(removeAttr(origBodyTag, 'data-shell'), 'home-v2 pg-shell pg-home');
  else if (mode === 'lobby') newBodyTag = setClass(removeAttr(origBodyTag, 'data-shell'), 'home-v2 pg-shell pg-lobby');
  else {
    let ot = removeAttr(origBodyTag, 'data-shell');
    ot = setClass(ot, ((getAttr(ot, 'class') || '') + ' pg-shell pg-content').trim());
    newBodyTag = ot;
  }

  const playHref = slug ? `/games/${slug}/lobby/` : '/games/24-game/lobby/';
  const navHtml = pgNav(mode === 'home', playHref);
  const legacyHtml = legacyInner.trim() ? `<div class="pg-legacy-chrome" aria-hidden="true">${legacyInner}</div>` : '';

  let out = html.slice(0, bodyStart) + newBodyTag + '\n' + navHtml + '\n' + legacyHtml + rebuiltMiddle + html.slice(bodyCloseStart);

  if (mode === 'home') {
    out = removeHomeEntryScript(out, ctx);
  }

  let scripts = '<script src="/js/playground-shell.js?v=1" defer></script>';
  if (out.indexOf('lang-switcher.js') === -1) {
    scripts = '<script src="/i18n/lang-switcher.js?v=40" defer></script>\n' + scripts;
  }
  out = out.replace('</body>', scripts + '\n</body>');
  out = injectHead(out, true);
  return out;
}

interface BundleItemLike {
  type?: string;
  isEntry?: boolean;
  name?: string;
  fileName?: string;
  facadeModuleId?: string | null;
}
interface HtmlCtxLike {
  filename?: string;
  bundle?: Record<string, BundleItemLike>;
}

function removeHomeEntryScript(html: string, ctx?: HtmlCtxLike): string {
  let out = html;
  const files = new Set<string>();
  const bundle = ctx && ctx.bundle ? ctx.bundle : {};
  for (const item of Object.values(bundle)) {
    if (item && item.type === 'chunk' && item.fileName) {
      if ((item.facadeModuleId && /src[\\/]main\.ts$/.test(item.facadeModuleId)) || (item.isEntry && item.name === 'home')) {
        files.add(item.fileName);
      }
    }
  }
  out = out.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, src: string) => {
    const cleanSrc = src.split('?')[0].replace(/^\//, '');
    for (const f of files) {
      if (cleanSrc === f || cleanSrc.endsWith('/' + f)) return '';
    }
    if (src.indexOf('/src/main.ts') !== -1) return '';
    return tag;
  });
  return out;
}

function injectHead(html: string, withPortalCss: boolean): string {
  const tag = withPortalCss
    ? '<link id="pgPortalCss" rel="stylesheet" href="/css/playground-portal.css?v=pg1">\n'
    : '<link id="pgGameCss" rel="stylesheet" href="/css/playground-game.css?v=pg1">\n';
  return html.replace(/<\/head>/i, '  ' + tag + '</head>');
}

function transformGamePage(html: string): string {
  const bodyM = /<body\b[^>]*>/i.exec(html);
  if (!bodyM || bodyM.index === undefined) return html;
  const newTag = addClass(bodyM[0], 'pg-game-page');
  const s = html.slice(0, bodyM.index) + newTag + html.slice(bodyM.index + bodyM[0].length);
  return injectHead(s, false);
}

function transformHubBody(html: string, kind: 'dh' | 'ws'): string {
  const doc = createDoc(html);
  const bodyM = /<body\b[^>]*>/i.exec(html);
  const mainM = /<main\b[^>]*>/i.exec(html);
  if (!bodyM || !mainM) return html;
  const mainNode = doc.extractAt(mainM.index);
  if (!mainNode || mainNode.tag !== 'main') return html;

  let newMain = setOpenTag(mainNode.outer, addClass(mainNode.openTag, 'pg-hub-main'));
  const navHtml = pgNav(false, '/games/24-game/lobby/');

  let headerNode: NodeInfo | null = null;
  const hRe = /<header\b[^>]*>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = hRe.exec(html))) {
    if (hm.index >= mainM.index) break;
    if (kind === 'ws' ? hasClass(hm[0], 'ws-top') : hasClass(hm[0], 'dh-top')) {
      headerNode = doc.extractAt(hm.index);
      break;
    }
  }

  let replaceStart = mainM.index;
  let insertHtml = navHtml + '\n' + newMain + '\n';
  if (kind === 'ws' && headerNode) {
    const whClean = stripOldLangSwitcher(headerNode.outer);
    const whNode = createDoc(whClean).extractAt(0);
    const whHtml = setOpenTag(whClean, addClass(whNode.openTag, 'pg-ws-top'));
    replaceStart = headerNode.start;
    insertHtml = navHtml + '\n' + whHtml + '\n' + newMain + '\n';
  } else if (kind === 'dh' && headerNode) {
    replaceStart = headerNode.start;
    insertHtml = navHtml + '\n' + newMain + '\n<div class="pg-legacy-chrome" aria-hidden="true">' + stripOldLangSwitcher(headerNode.outer) + '</div>\n';
  }

  let out = html.slice(0, replaceStart) + insertHtml + html.slice(mainNode.end);
  let bt = removeAttr(bodyM[0], 'data-shell');
  bt = setClass(bt, ((getAttr(bt, 'class') || '') + ' pg-shell pg-content pg-hub-page').trim());
  out = out.replace(bodyM[0], () => bt);

  let scripts = '<script src="/js/playground-shell.js?v=1" defer></script>';
  if (out.indexOf('lang-switcher.js') === -1) {
    scripts = '<script src="/i18n/lang-switcher.js?v=40" defer></script>\n' + scripts;
  }
  out = out.replace('</body>', scripts + '\n</body>');
  out = injectHead(out, true);
  return out;
}

export function playgroundHtmlTransform(html: string, relFilename: string, ctx?: HtmlCtxLike): string {
  const clean = relFilename.replace(/\\/g, '/');
  const relPath = '/' + clean.replace(/^\/+/, '');
  const mLobby = relPath.match(/^\/games\/(24-game|sudoku|sudoku-6x6|sudoku-4x4|equation-pyramid)\/lobby\/index\.html$/);
  if (mLobby) return transformPortalBody(html, 'lobby', mLobby[1] as Slug, ctx);
  if (/^\/games\/(24-game|sudoku|sudoku-6x6|sudoku-4x4|equation-pyramid)\/index\.html$/.test(relPath)) return transformGamePage(html);
  if (relPath === '/index.html') return transformPortalBody(html, 'home', null, ctx);
  if (relPath === '/zh/index.html') return localizeZhHome(transformPortalBody(html, 'home', null, ctx));
  if (relPath === '/daily/index.html' || relPath === '/me/index.html' || relPath === '/shop/index.html') return transformHubBody(html, 'dh');
  if (relPath === '/worksheets/index.html') return transformHubBody(html, 'ws');
  return html;
}

export function playgroundShell() {
  return {
    name: 'playground-shell',
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string, ctx?: HtmlCtxLike) {
        const filename = (ctx && ctx.filename ? ctx.filename : '').replace(/\\/g, '/');
        const rootNorm = ROOT.replace(/\\/g, '/');
        const rel = filename.indexOf(rootNorm + '/') === 0 ? filename.slice(rootNorm.length + 1) : filename;
        if (!rel) return html;
        return playgroundHtmlTransform(html, rel, ctx);
      },
    },
  };
}
