/**
 * E4-03 · 24 点视图层 HTML 构建器与纯展示函数。
 * 只产出字符串 / 纯数据映射，不持有对局状态、不注册事件、不修改全局状态。
 */

import { i18nT, i18nSafe, escHtml } from '../_shared/i18n-t';
import { safeEval } from './engine';
import type { Competition, EloEntry, RaceEntry, ChatMsg } from './competition';
import type { Difficulty } from './engine';

export const SUITS = ['♠', '♥', '♦', '♣'];

export const cardLabel = (v: number): string =>
  v === 1 ? 'A' : v === 11 ? 'J' : v === 12 ? 'Q' : v === 13 ? 'K' : String(v);

export const prettyFormula = (f: string): string =>
  f.replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/-/g, ' − ');

export const trimNum = (r: number): string => (Math.round(r * 100) / 100).toString();

export const fmtClock = (s: number): string => {
  const sec = Math.max(0, Math.round(s));
  const m = Math.floor(sec / 60);
  const ss = sec % 60;
  return m + ':' + (ss < 10 ? '0' : '') + ss;
};

export const fmtTime = (ms: number): string => {
  const s = (Number(ms) || 0) / 1000;
  return s >= 60 ? Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60).toFixed(1) : s.toFixed(1) + 's';
};

const DIFF_KEY: Record<string, string> = {
  easy: 'difficulty.easy',
  standard: 'difficulty.standard',
  medium: 'difficulty.medium',
  hard: 'difficulty.hard',
};
export const diffLabel = (d: Difficulty): string => i18nSafe(DIFF_KEY[d] || `difficulty.${d}`);

export function buildCardsHtml(o: {
  numbers: readonly number[];
  usedCardIndices: ReadonlySet<number>;
  dealing: boolean;
  lastClickIndex: number;
}): string {
  return o.numbers
    .map((n, i) => {
      const used = o.usedCardIndices.has(i);
      const red = i === 1 || i === 3;
      const dealCls = o.dealing && !used ? 'dealing' : '';
      const selCls = !used && i === o.lastClickIndex ? 'selected' : '';
      const delay = o.dealing ? ` style="animation-delay:${i * 70}ms"` : '';
      return (
        `<div class="card ${used ? 'used' : ''} ${red ? 'red' : ''} ${dealCls} ${selCls}" data-i="${i}"` +
        ` role="button" tabindex="0" aria-label="${i18nT('mg.g24_card_aria', { n: cardLabel(n) })}"${delay}>` +
        `<div class="suit">${SUITS[i]}</div>` +
        `<div class="num">${cardLabel(n)}</div>` +
        `<div class="suit br">${SUITS[i]}</div></div>`
      );
    })
    .join('');
}

export function buildFormulaHtml(formula: string): string {
  if (!formula) return `<span class="ph">${i18nSafe('mg.g24_formula_ph')}</span>`;
  return prettyFormula(formula)
    .split('')
    .map((c) => {
      if ('+-*/'.includes(c)) {
        const sym = ({ '+': '+', '-': '−', '*': '×', '/': '÷' } as Record<string, string>)[c];
        return `<span class="op">${sym}</span>`;
      }
      return `<span class="tok">${c}</span>`;
    })
    .join('');
}

export const statRow = (k: string, v: string | number): string =>
  `<div class="stat-row"><span>${k}</span><b>${v}</b></div>`;

export const AVATAR_ICON: Record<string, string> = {
  'a-cat': '🐱', 'a-dog': '🐶', 'a-frog': '🐸', 'a-owl': '🦉',
  'a-tiger': '🐯', 'a-bear': '🐻', 'a-penguin': '🐧', 'a-unicorn': '🦄',
  'a-robot': '🤖', 'a-ghost': '👻', 'a-turtle': '🐢', 'a-rabbit': '🐰',
  'a-fox': '🦊', 'a-panda': '🐼', 'a-lion': '🦁', 'a-octo': '🐙',
  'a-dragon': '🐲', 'a-unicorn-s': '🦄', 'a-robot-s': '🤖', 'a-galaxy': '🌌',
};
export const avatarIcon = (id?: string | null): string => (id && AVATAR_ICON[id]) || '🎭';

export const TIERS = [
  { name: 'Bronze', emoji: '🥉', min: 0 },
  { name: 'Silver', emoji: '🥈', min: 1200 },
  { name: 'Gold', emoji: '🥇', min: 1400 },
  { name: 'Platinum', emoji: '💠', min: 1600 },
  { name: 'Diamond', emoji: '💎', min: 1800 },
  { name: 'Master', emoji: '👑', min: 2000 },
];
export const tierOf = (elo: number) => [...TIERS].reverse().find((t) => elo >= t.min) || TIERS[0];
export const tierEmoji = (n?: string | null): string => TIERS.find((t) => t.name === n)?.emoji || '';
export const tierClass = (n?: string | null): string => (n ? ' t-' + n.toLowerCase().replace(/[^a-z]/g, '') : '');

export function pstatHtml(o: { avatar?: string | null; name?: string | null; elo?: number | null; tier?: string | null }): string {
  const elo = o.elo != null ? `<span class="elo">${o.elo}</span>` : '';
  const tier = o.tier ? `<span class="tier">${tierEmoji(o.tier)}${escHtml(o.tier)}</span>` : '';
  return (
    `<span class="pstat${tierClass(o.tier)}"><span class="md-av">${avatarIcon(o.avatar)}</span>` +
    `<span>${escHtml(o.name || 'You')}</span>${elo}${tier}</span>`
  );
}

export function buildSideHtml(o: {
  mode: string;
  compActive: boolean;
  compDone: number;
  compTotal: number;
  compSpectatorCount: number;
  dailyStarted: boolean;
  timedSolved: number;
  timedBest: number;
  scores: { solved: number; skipped: number };
  combo: number;
}): string {
  if (o.mode === 'battle' && o.compActive) {
    return (
      `<div class="panel"><h3>${i18nT('mg.g24_side_live_title')}</h3>` +
      `<div class="race-hd"><span class="rh-title">${i18nT('mg.g24_side_live_standings')}</span>` +
      `<span class="rh-count"><b id="raceDone">${o.compDone}</b> / <b id="raceTotal">${o.compTotal}</b> ${escHtml(i18nT('mg.g24_side_solved_suffix'))}</span></div>` +
      (o.compSpectatorCount > 0 ? `<div class="race-empty">👀 ${i18nT('mg.g24_side_watching', { n: o.compSpectatorCount })}</div>` : '') +
      `<div class="race-list" id="raceList"><div class="race-empty">${escHtml(i18nT('mg.g24_side_no_sub'))}</div></div></div>` +
      `<div class="panel"><h3>${i18nT('mg.g24_side_how_title')}</h3>` +
      `<div class="hint-step"><b>1</b><span>${escHtml(i18nT('mg.g24_side_how_1'))}</span></div>` +
      `<div class="hint-step"><b>2</b><span>${escHtml(i18nT('mg.g24_side_how_2'))}</span></div>` +
      `<div class="hint-step"><b>3</b><span>${escHtml(i18nT('mg.g24_side_how_3'))}</span></div></div>`
    );
  }
  const myStats =
    `<div class="panel"><h3>${i18nT('mg.g24_my_stats')}</h3>` +
    statRow(i18nSafe('mg.sg_st_solved'), o.scores.solved) +
    statRow(i18nT('mg.sg_st_skipped'), o.scores.skipped) +
    statRow(i18nT('mg.sg_st_streak'), o.combo) +
    `<div class="hint-step" style="margin-top:10px"><b>·</b><span>${escHtml(i18nT('mg.g24_side_daily_same'))}</span></div></div>`;
  if (o.mode === 'daily') {
    if (!o.dailyStarted) {
      return (
        `<div class="panel"><h3>${i18nT('mg.g24_side_daily_rules')}</h3>` +
        `<div class="hint-step"><b>1</b><span>${escHtml(i18nT('mg.g24_side_daily_1'))}</span></div>` +
        `<div class="hint-step"><b>2</b><span>${escHtml(i18nT('mg.g24_side_daily_2'))}</span></div>` +
        `<div class="hint-step"><b>3</b><span>${escHtml(i18nT('mg.g24_side_daily_3'))}</span></div>` +
        `<div class="hint-step"><b>4</b><span>${escHtml(i18nT('mg.g24_side_daily_4'))}</span></div>` +
        `<div class="hint-step"><b>5</b><span>${escHtml(i18nT('mg.g24_side_daily_5'))}</span></div></div>` +
        myStats
      );
    }
    return (
      `<div class="panel"><h3>${i18nT('mg.g24_side_daily_board')}</h3>` +
      `<div class="race-hint">${escHtml(i18nT('mg.g24_side_daily_medals'))}</div>` +
      `<div class="race-list" id="dailyBoard"><div class="race-empty">${escHtml(i18nT('common.loading'))}</div></div></div>` +
      myStats
    );
  }
  if (o.mode === 'timed') {
    return (
      `<div class="panel"><h3>${i18nT('mg.g24_side_timed_title')}</h3>` +
      `<div class="hint-step"><b>1</b><span>${escHtml(i18nT('mg.g24_side_timed_1'))}</span></div>` +
      `<div class="hint-step"><b>2</b><span>${escHtml(i18nT('mg.g24_side_timed_2'))}</span></div>` +
      `<div class="hint-step"><b>3</b><span>${escHtml(i18nT('mg.g24_side_timed_3'))}</span></div></div>` +
      `<div class="panel"><h3>${i18nT('mg.g24_side_this_session')}</h3>` +
      statRow(i18nSafe('mg.sg_st_solved'), o.timedSolved) +
      statRow(i18nT('mg.sg_st_best'), o.timedBest ? o.timedBest.toFixed(1) + 's' : '—') +
      statRow(i18nT('mg.sg_st_skipped'), o.scores.skipped) +
      statRow(i18nT('mg.sg_st_streak'), o.combo) +
      '</div>'
    );
  }
  return (
    `<div class="panel"><h3>${i18nT('mg.g24_qs_title')}</h3>` +
    `<div class="hint-step"><b>1</b><span>${i18nT('mg.g24_qs_1')}</span></div>` +
    `<div class="hint-step"><b>2</b><span>${i18nT('mg.g24_qs_2')}</span></div>` +
    `<div class="hint-step"><b>3</b><span>${i18nT('mg.g24_qs_3')}</span></div>` +
    `<p class="brand-hint">${i18nT('mg.g24_qs_brand')}</p></div>` +
    `<div class="panel"><h3>${i18nT('mg.g24_my_stats')}</h3>` +
    statRow(i18nSafe('mg.sg_st_solved'), o.scores.solved) +
    statRow(i18nT('mg.sg_st_skipped'), o.scores.skipped) +
    statRow(i18nT('mg.sg_st_streak'), o.combo) +
    '</div>'
  );
}

export function resultModalHtml(o: { win: boolean; sols?: number; answer?: string | null }): string {
  let html = '<h2 class="win-c">🎉 Solved!</h2>';
  if (o.sols != null) html += `<p class="sub">${o.sols} solution${o.sols === 1 ? '' : 's'} for this puzzle</p>`;
  if (o.answer) {
    let p = o.answer;
    if (p.startsWith('(') && p.endsWith(')')) p = p.slice(1, -1);
    html += `<div class="sol">${p.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−')} = 24</div>`;
  }
  html += '<div class="row"><button class="btn primary" id="mNext">🂠 New Deal</button></div>';
  return html;
}

/** 提示文案拆出「最小可算一步」子表达式与近似值（纯函数）。 */
export function hintStep(ansExpr: string): { step: string; approx: string } {
  const e = ansExpr.replace(/^\(|\)$/g, '');
  const bin = e.match(/-?\d+\s*[×÷\*\/]\s*-?\d+/);
  const step = bin ? bin[0] : e;
  let approx = '';
  try {
    const v = safeEval(step.replace(/[×]/g, '*').replace(/[÷]/g, '/').replace(/[−]/g, '-'));
    approx = ` → ~${Math.round(v)}`;
  } catch { /* 拆不出来也不强算 */ }
  return { step, approx };
}

const dailySpeedBadge = (total: unknown): string => {
  const t = Number(total);
  if (!Number.isFinite(t) || t <= 0) return '';
  if (t <= 30) return `<span class="rr-badge gold" title="${i18nT('mg.gs_medal_gold')}">🥇</span>`;
  if (t <= 60) return `<span class="rr-badge silver" title="${i18nT('mg.gs_medal_silver')}">🥈</span>`;
  if (t <= 120) return `<span class="rr-badge bronze" title="${i18nT('mg.gs_medal_bronze')}">🥉</span>`;
  return '';
};

const dailyRow = (rankLabel: string, name: string, score: string, extraCls = '', avatarGlyph = '🐱', badgeHtml = ''): string =>
  `<div class="race-row ${extraCls}">` +
  `<span class="rr-avatar md-av">${avatarGlyph}</span>` +
  `<span class="rr-rank">${rankLabel}</span>` +
  `<span class="rr-name">${escHtml(name)}</span>` +
  `<span class="rr-time">${score}${badgeHtml}</span></div>`;

export interface DailyRankRow {
  rank?: number;
  nickname?: string;
  avatar?: string | null;
  total?: number;
  times?: (number | null)[];
}

const dailyScoreText = (times: unknown, total: unknown, dailyN: number): string => {
  const solved = Array.isArray(times) ? times.filter((x) => x != null).length : 0;
  return `${solved}/${dailyN} · ${Number(total ?? 0).toFixed(1)}s`;
};

export function dailyBoardRowsHtml(top: DailyRankRow[], me: DailyRankRow | null, profileAvatar: string | null, dailyN: number): string {
  let html = top
    .slice(0, 20)
    .map((e, i) =>
      dailyRow(
        String(e.rank ?? i + 1),
        e.nickname || 'Player',
        dailyScoreText(e.times, e.total, dailyN),
        i === 0 ? 'r1' : '',
        avatarIcon(e.avatar),
        dailySpeedBadge(e.total),
      ),
    )
    .join('');
  if (me && me.rank) {
    html += dailyRow(String(me.rank), 'You', dailyScoreText(me.times, me.total, dailyN), 'me', avatarIcon(profileAvatar), dailySpeedBadge(me.total));
  }
  return html;
}

export function dailyPreStartHtml(key: string, diffs: readonly Difficulty[], n: number, winSec: number): string {
  const diffChips = diffs.map((d) => `<span class="diff-chip d-${d}">${diffLabel(d)}</span>`).join('');
  return (
    '<div class="banner daily">' +
    '<div class="daily-top"><div class="daily-meta">' +
    `<div class="b-title">📅 Daily Challenge ${key}</div>` +
    `<div class="b-sub">${n} puzzles · same set worldwide · ${winSec}s each · server-timed</div>` +
    '</div></div>' +
    '<div class="db-diffs">' + diffChips + '</div>' +
    '<button class="btn primary db-start" id="dbStart">🂠 Start Challenge</button>' +
    `<p class="db-hint">Cards reveal and the timer starts when you begin; solve all ${n} to win</p>` +
    '</div>'
  );
}

export function dailyBannerHtml(o: { key: string; idx: number; total: number; curDiff: Difficulty; canSubmit: boolean; timeLeft: number }): string {
  return (
    '<div class="banner daily">' +
    '<div class="daily-top"><div class="daily-meta">' +
    `<div class="b-title">📅 Daily Challenge ${o.key}</div>` +
    `<div class="b-sub">${i18nT('mg.g24_daily_puzzle_of', { n: o.idx + 1, total: o.total })} · <b>${diffLabel(o.curDiff)}</b> · ${i18nT('mg.g24_daily_global_same')}` +
    (o.canSubmit ? '' : ` · <b>${i18nT('mg.g24_daily_offline')}</b>`) +
    '</div></div></div>' +
    '<div class="db-timer"><div class="db-timer-fill" id="dbTimerFill"></div></div>' +
    `<div class="db-clock" id="dbClock">${fmtClock(o.timeLeft)}</div>`
  );
}

export function timedBannerHtml(o: { limit: number; solved: number; best: number; timeLeft: number }): string {
  return (
    '<div class="banner daily timed">' +
    '<div class="daily-top"><div class="daily-meta">' +
    `<div class="b-title">⏱ Timed Practice · ${o.limit}s per deal</div>` +
    '<div class="b-sub">Solved <b id="tmSolved">' +
    o.solved +
    '</b> · Best <b id="tmBest">' +
    (o.best ? o.best.toFixed(1) + 's' : '—') +
    '</b> · unsolved deals just move on</div>' +
    '</div></div>' +
    '<div class="db-timer"><div class="db-timer-fill" id="dbTimerFill"></div></div>' +
    `<div class="db-clock" id="dbClock">${fmtClock(o.timeLeft)}</div>`
  );
}

export function battleBannerHtml(round: number, maxRounds: number): string {
  return (
    `<div class="banner battle"><div><div class="b-title">${escHtml(
      i18nT('mg.g24_round_ban_title', { round, max: maxRounds }),
    )}</div>` +
    `<div class="b-sub">${escHtml(i18nT('mg.g24_round_ban_sub'))}</div></div></div>`
  );
}

export const CHAT_EMOJI = ['😂', '🔥', '😡', '👍', '💡', '🎯', '😱', '🏆'];

export function chatBubbleHtml(m: ChatMsg): string {
  return (
    `<div class="chat-bub ${m.self ? 'me' : 'opp'}">` +
    `<span class="who">${escHtml(m.self ? 'You' : m.name)}</span>${escHtml(m.text)}</div>`
  );
}

export function chatDockHtml(scope: string): string {
  return (
    `<div class="chat-dock" data-chat-dock="${scope}">` +
    '<div class="chat-hd"><b>💬 Room chat</b><span>only this room</span></div>' +
    '<div class="chat-log" data-chat-log></div>' +
    `<div class="chat-rail">${CHAT_EMOJI.map((e) => `<button type="button" data-chat-emoji="${e}" aria-label="${escHtml(i18nT('mg.shared_aria_send_emoji', { e }))}">${e}</button>`).join('')}</div>` +
    '<div class="chat-input-row">' +
    `<input type="text" maxlength="200" placeholder="${i18nT('mg.sg_chat_placeholder')}" data-chat-input aria-label="${i18nT('mg.sg_chat_aria')}" />` +
    `<button type="button" class="send" data-chat-send>${escHtml(i18nT('mg.shared_send'))}</button>` +
    '</div></div>'
  );
}

export function roomPlayersHtml(o: { players: Competition['players']; myName: string; isHost: boolean }): string {
  return Object.keys(o.players)
    .map((name) => {
      const me = name === o.myName;
      const p = o.players[name] || ({} as { avatar?: string | null });
      return (
        `<div class="rp-item${me ? ' me' : ''}"><span class="md-av">${avatarIcon(p.avatar)}</span>` +
        `<span>${escHtml(name)}</span>` +
        (me
          ? `<span class="rp-host">${escHtml(
              `${i18nT('mg.shared_lbl_you')}${o.isHost ? ' · ' + i18nT('mg.shared_lbl_host') : ''}`,
            )}</span>`
          : '') +
        '</div>'
      );
    })
    .join('');
}

export function raceProgressListHtml(rows: RaceEntry[], myName: string): string {
  if (!rows.length) return `<div class="race-empty">${i18nT('mg.g24_side_no_sub')}</div>`;
  let html = '';
  for (let i = 0; i < rows.length && i < 10; i++) {
    const r = rows[i] || ({} as RaceEntry);
    const cls = (i === 0 ? 'r1' : '') + (r.name === myName ? ' me' : '');
    html +=
      `<div class="race-row ${cls}"><span class="rr-rank">${i + 1}</span>` +
      `<span class="rr-name">${escHtml(r.name || '')}</span>` +
      `<span class="rr-time">${r.time != null ? fmtTime(r.time) : '✓'}</span></div>`;
  }
  if (rows.length > 10) html += `<div class="race-more">+${rows.length - 10} more players…</div>`;
  return html;
}

export function raceRoundResultHtml(d: { round: number; ranking: RaceEntry[] }, myName: string): string {
  const rk = d.ranking || [];
  let html = `<h2 class="win-c" style="font-size:20px">🏁 Round ${d.round} Result</h2>`;
  html += '<div class="final-list" style="max-height:34vh">';
  for (let i = 0; i < rk.length && i < 8; i++) {
    const r = rk[i] || ({} as RaceEntry);
    html +=
      `<div class="final-row${r.name === myName ? ' me' : ''}${i < 1 ? ' r1' : ''}">` +
      `<span class="fr-rank">#${i + 1}</span><span class="fr-name">${escHtml(r.name || '')}</span>` +
      `<span class="fr-score">${r.ok ? fmtTime(r.time || 0) : '—'}</span></div>`;
  }
  html += '</div><p class="sub">Next round starting…</p>';
  return html;
}

const DEMO_NOTICE_HTML =
  '<p class="sub" style="margin:12px 0 6px">🤖 Practice vs bots</p>' +
  '<div class="elo-grid"><div class="elo-row"><span class="n">Offline practice — bots, not players.</span></div>' +
  '<div class="elo-row"><span class="n">No Elo or tier changes on this deployment.</span></div></div>';

export function eloBlockHtml(elo: EloEntry[] | undefined, demo: boolean, myName: string): string {
  if (!elo || !elo.length) return '';
  const ratedElo = elo.filter((e) => typeof e.elo === 'number');
  if (!ratedElo.length) return '';
  if (demo) return DEMO_NOTICE_HTML;
  const mine = elo.find((e) => e.name === myName);
  const rows = ratedElo
    .slice(0, 10)
    .map((e) => {
      const isMe = e.name === myName;
      const cls = e.delta > 0 ? 'up' : e.delta < 0 ? 'down' : 'flat';
      const dtxt = (e.delta > 0 ? '+' : '') + e.delta;
      const avg = typeof e.elo === 'number' ? Math.round(e.elo - e.delta) : null;
      const eloTxt = avg != null ? `<span class="v">${avg} → ${e.elo}</span>` : `<span class="v">${e.elo}</span>`;
      return (
        `<div class="elo-row${isMe ? ' me' : ''}"><span class="md-av">${avatarIcon(e.avatar)}</span>` +
        `<span class="n">${escHtml(e.nickname || e.name)}</span>${eloTxt}` +
        `<span class="d ${cls}">${dtxt}</span></div>`
      );
    })
    .join('');
  let flash = '';
  if (mine) {
    const tc = mine.tierChange;
    let fromName = tc ? tc.from : null;
    let toName = tc ? tc.to : null;
    let promoted = tc ? !!tc.promoted : false;
    const oldElo = typeof mine.elo === 'number' && typeof mine.delta === 'number' ? mine.elo - mine.delta : null;
    if (oldElo != null && (!fromName || fromName === toName)) {
      const f = tierOf(oldElo).name;
      const t = tierOf(mine.elo).name;
      if (f !== t) {
        fromName = f;
        toName = t;
        promoted = TIERS.findIndex((x) => x.name === t) > TIERS.findIndex((x) => x.name === f);
      }
    }
    if (fromName && toName && fromName !== toName) {
      flash =
        `<div class="tier-flash${promoted ? '' : ' demoted'}">${escHtml(
          i18nT(promoted ? 'mg.g24_promoted' : 'mg.g24_demoted'),
        )} ` +
        `${tierEmoji(toName)} ${escHtml(toName)}</div>`;
    }
  }
  return (
    `<p class="sub" style="margin:12px 0 6px">${escHtml(i18nT('mg.g24_elo_rated'))}</p>` +
    `<div class="elo-grid">${rows}</div>${flash}`
  );
}

export function raceGameOverHtml(
  d: { ranking: RaceEntry[]; elo?: EloEntry[] },
  o: { myName: string; displayCap: number; demo: boolean; canRematch?: boolean },
): { html: string; me: RaceEntry | null } {
  const rk = d.ranking || [];
  let me: RaceEntry | null = null;
  for (const r of rk) if (r.name === o.myName) me = r;
  const heading = me
    ? me.rank === 1
      ? i18nT('mg.g24_you_won_comp')
      : i18nT('mg.g24_rank_you', { rank: me.rank ?? 0 })
    : i18nT('mg.g24_comp_over');
  let html = `<h2 class="${me && me.rank === 1 ? 'win-c' : me ? 'draw-c' : 'lose-c'}">${escHtml(heading)}</h2>`;
  html += `<p class="sub">${escHtml(i18nT('mg.g24_cap_players', { n: rk.length, cap: o.displayCap }))}</p>`;
  html += eloBlockHtml(d.elo, o.demo, o.myName);
  html += '<div class="final-list">';
  for (let i = 0; i < rk.length; i++) {
    const r = rk[i] || ({} as RaceEntry);
    const rank = r.rank || i + 1;
    html +=
      `<div class="final-row${r.name === o.myName ? ' me' : ''}${i < 1 ? ' r1' : ''}">` +
      `<span class="fr-rank">#${rank}</span><span class="fr-name">${escHtml(r.name || '')}</span>` +
      `<span class="fr-score">${r.solved != null ? r.solved + ' solved' : ''}${r.ok ? ' · ' + fmtTime(r.time || 0) : ''}</span></div>`;
  }
  const againLabel = o.canRematch ? i18nT('mg.mp_rematch_btn') : i18nT('common.play_again');
  html +=
    `</div><div class="row"><button class="btn primary" id="goAgain">${escHtml(againLabel)}</button>` +
    '<button class="btn ghost" id="goShare">🔗 Share Results</button>' +
    `<button class="btn ghost" id="goHome">${escHtml(i18nT('mg.shared_back'))}</button></div>`;
  if (o.canRematch) {
    html += `<p class="sub" id="goRematchStatus" aria-live="polite">${escHtml(i18nT('mg.mp_rematch_hint'))}</p>`;
  }
  return { html, me };
}
