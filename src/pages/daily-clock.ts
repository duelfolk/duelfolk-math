/* ═══════════════════════════════════════════════════════════════
   E1-06 Daily boundary helpers — NumeriDuel /daily/
   - 后端 /api/daily/* 日界线为 UTC 00:00（todayYmd() 取 UTC 年月日）
   - 日期标签统一由 API 权威 date 渲染为 YYYY-MM-DD（Intl.DateTimeFormat UTC）
   - 倒计时锚定权威重置时刻，并叠加 HTTP Date 响应头校准的时钟偏移
   - 词典 dictVersion:72 中历史 UTC+8/上海日文案不再用于本页展示（不改词典 JSON）
   ═══════════════════════════════════════════════════════════════ */

export type NdDailyLang = 'en' | 'zh' | 'ja' | 'es' | 'fr' | 'de';

export interface NdDailyCopy {
  dateSuffix: string;
  heroSub: string;
  resetLabel: string;
  rankNote: string;
}

export const ND_DAILY_COPY: Record<NdDailyLang, NdDailyCopy> = {
  en: {
    dateSuffix: '{d} · UTC day',
    heroSub: 'One seeded puzzle set worldwide, refreshed at 00:00 UTC (midnight UTC). Finish any of them to keep the streak. Nothing is uploaded — progress lives in your browser.',
    resetLabel: 'New set in (00:00 UTC)',
    rankNote: "Daily boards rank <b>today's finishers by time</b> (UTC day, reset 00:00 UTC). Elo ladder is the all-time PvP rating across games. Anonymized nicknames only.",
  },
  zh: {
    dateSuffix: '{d} · UTC 日',
    heroSub: '全球同一套每日题，每天 00:00 UTC（协调世界时零点）准时刷新。完成任意一款即可保住连胜，进度仅保存在你的浏览器中。',
    resetLabel: '换题倒计时（00:00 UTC）',
    rankNote: '每日榜按<b>今日完赛用时</b>排名（UTC 日，00:00 UTC 重置）。Elo 天梯为跨游戏历史积分，昵称已匿名化。',
  },
  ja: {
    dateSuffix: '{d} · UTC デイ',
    heroSub: '世界共通のシード問題セット。毎日 00:00 UTC（世界標準時の午前0時）に更新されます。いずれかを完了すれば連続記録を維持。進行状況はブラウザ内のみに保存されます。',
    resetLabel: '問題更新まで（00:00 UTC）',
    rankNote: 'デイリーランキングは<b>今日のクリアタイム</b>順（UTC 日、00:00 UTC リセット）。Elo レーティングは全期間の対戦レーティングです。ニックネームは匿名化されます。',
  },
  es: {
    dateSuffix: '{d} · día UTC',
    heroSub: 'Un mismo set sembrado para todo el mundo, actualizado a las 00:00 UTC (medianoche UTC). Completa cualquiera para mantener tu racha. Nada se sube: el progreso queda en tu navegador.',
    resetLabel: 'Nuevo set en (00:00 UTC)',
    rankNote: 'Las clasificaciones diarias ordenan por <b>tiempo de finalización de hoy</b> (día UTC, reinicio 00:00 UTC). La escalera Elo es la puntuación PvP histórica entre juegos. Solo apodos anonimizados.',
  },
  fr: {
    dateSuffix: '{d} · jour UTC',
    heroSub: "Une même série générée pour tous, renouvelée à 00:00 UTC (minuit UTC). Terminez-en une pour garder votre série. Rien n'est envoyé : la progression reste dans votre navigateur.",
    resetLabel: 'Nouvelle série dans (00:00 UTC)',
    rankNote: "Les classements quotidiens classent par <b>temps de fin aujourd'hui</b> (jour UTC, réinitialisation 00:00 UTC). Le ladder Elo est le classement PvP historique des jeux. Pseudos anonymisés uniquement.",
  },
  de: {
    dateSuffix: '{d} · UTC-Tag',
    heroSub: 'Ein identischer Seed-Satz weltweit, aktualisiert um 00:00 UTC (Mitternacht UTC). Schließe eine Runde ab, um deine Serie zu halten. Es wird nichts hochgeladen – der Fortschritt bleibt in deinem Browser.',
    resetLabel: 'Neues Set in (00:00 UTC)',
    rankNote: 'Die Tagesränge sortieren nach <b>heutiger Zielzeit</b> (UTC-Tag, Reset 00:00 UTC). Die Elo-Leiter ist das zeitlose PvP-Rating über alle Spiele. Nur anonymisierte Namen.',
  },
};

const DAY_MS = 86400000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YMD_RE = /^(\d{4})(\d{2})(\d{2})$/;

export function normalizeLang(raw: string | null | undefined): NdDailyLang {
  const s = String(raw || '').toLowerCase().slice(0, 2);
  return s === 'zh' || s === 'ja' || s === 'es' || s === 'fr' || s === 'de' ? s : 'en';
}

export function copyFor(lang: string | null | undefined): NdDailyCopy {
  return ND_DAILY_COPY[normalizeLang(lang)];
}

function validParts(y: string, m: string, d: string): boolean {
  const mo = Number(m);
  const da = Number(d);
  return Number(y) > 0 && mo >= 1 && mo <= 12 && da >= 1 && da <= 31;
}

export function ymdCompactToIso(ymd: string | null | undefined): string | null {
  const m = YMD_RE.exec(String(ymd || '').trim());
  if (!m || !validParts(m[1], m[2], m[3])) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function normalizeIsoDate(input: string | null | undefined): string | null {
  const s = String(input || '').trim();
  const m = ISO_RE.exec(s);
  if (m && validParts(m[1], m[2], m[3])) return s;
  return ymdCompactToIso(s);
}

/** 用 Intl.DateTimeFormat（UTC）把 ISO 日期规范为 YYYY-MM-DD，与浏览器时区无关。 */
export function isoDayLabel(isoDate: string): string {
  const norm = normalizeIsoDate(isoDate);
  if (!norm) return String(isoDate || '');
  const d = new Date(norm + 'T00:00:00.000Z');
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d);
  const get = (t: string): string => parts.find((p) => p.type === t)?.value || '';
  const y = get('year');
  const m = get('month');
  const day = get('day');
  return y && m && day ? `${y}-${m}-${day}` : norm;
}

export function utcIsoDateOf(nowMs: number): string {
  const d = new Date(nowMs);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

export function nextUtcMidnightMs(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

function toMs(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string' && v) {
    const t = Date.parse(v);
    if (Number.isFinite(t) && t > 0) return t;
  }
  return 0;
}

export interface DailyResetOpts {
  resetAt?: unknown;
  endsAt?: unknown;
  dateIso?: string | null;
  nowMs: number;
}

/** 解析下一次重置时刻：优先 API resetAt，其次 API 权威 date 的次日 UTC 00:00，再 endsAt / 当前时刻下一 UTC 零点。 */
export function resolveDailyResetMs(opts: DailyResetOpts): number {
  const fromResetAt = toMs(opts.resetAt);
  if (fromResetAt > 0) return fromResetAt;
  const norm = normalizeIsoDate(opts.dateIso);
  let target = 0;
  if (norm) target = Date.parse(norm + 'T00:00:00.000Z') + DAY_MS;
  if (!target) {
    const fromEnd = toMs(opts.endsAt);
    target = fromEnd || nextUtcMidnightMs(opts.nowMs);
  }
  while (target - opts.nowMs <= 0) target += DAY_MS;
  return target;
}

export function fmtHms(ms: number): string {
  const left = Math.max(0, Math.floor(ms));
  const h = Math.floor(left / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s)}`;
}
