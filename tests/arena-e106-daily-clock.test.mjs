import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ND_DAILY_COPY, normalizeLang, copyFor, ymdCompactToIso, normalizeIsoDate,
  isoDayLabel, utcIsoDateOf, nextUtcMidnightMs, resolveDailyResetMs, fmtHms,
} from '../src/pages/daily-clock.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['en', 'zh', 'ja', 'es', 'fr', 'de'];

test('E1-06 ND date normalization & Intl UTC label', () => {
  assert.equal(ymdCompactToIso('20261227'), '2026-12-27');
  assert.equal(ymdCompactToIso('20261301'), null);
  assert.equal(ymdCompactToIso('bad'), null);
  assert.equal(normalizeIsoDate('20261227'), '2026-12-27');
  assert.equal(normalizeIsoDate('2026-12-27'), '2026-12-27');
  assert.equal(isoDayLabel('2026-12-27'), '2026-12-27');
  assert.equal(utcIsoDateOf(Date.UTC(2026, 11, 27, 23, 59, 59)), '2026-12-27');
  assert.equal(utcIsoDateOf(Date.UTC(2026, 11, 28, 0, 0, 0)), '2026-12-28');
  assert.equal(normalizeLang('zh-CN'), 'zh');
  assert.equal(normalizeLang('xx'), 'en');
});

test('E1-06 ND countdown boundary is UTC 00:00 (not UTC+8 midnight at 16:00 UTC)', () => {
  const dIso = '2026-12-27';
  const next = Date.parse('2026-12-28T00:00:00.000Z');
  assert.equal(nextUtcMidnightMs(Date.UTC(2026, 11, 27, 15, 59, 0)), next);
  assert.equal(resolveDailyResetMs({ dateIso: dIso, nowMs: Date.UTC(2026, 11, 27, 15, 59, 0) }), next);
  assert.equal(resolveDailyResetMs({ dateIso: dIso, nowMs: Date.UTC(2026, 11, 27, 16, 0, 0) }), next);
  assert.equal(fmtHms(next - Date.UTC(2026, 11, 27, 15, 59, 0)), '08:01:00');
  // explicit resetAt wins; stale date rolls forward to next future midnight
  assert.equal(resolveDailyResetMs({ resetAt: '2026-12-28T05:00:00.000Z', dateIso: dIso, nowMs: 0 }), Date.parse('2026-12-28T05:00:00.000Z'));
  assert.equal(resolveDailyResetMs({ dateIso: '2026-12-26', nowMs: Date.UTC(2026, 11, 27, 10, 0, 0) }), next);
  assert.equal(fmtHms(-500), '00:00:00');
});

test('E1-06 ND six-language copy is non-empty, UTC-accurate and free of UTC+8 / Shanghai', () => {
  for (const l of LANGS) {
    const c = ND_DAILY_COPY[l];
    for (const k of ['dateSuffix', 'heroSub', 'resetLabel', 'rankNote']) {
      assert.ok(typeof c[k] === 'string' && c[k].trim().length >= 5, `${l}.${k} non-empty`);
      assert.ok(c[k].includes('UTC'), `${l}.${k} mentions UTC`);
      assert.ok(!c[k].includes('UTC+8') && !/Shanghai|上海|上海时间/.test(c[k]), `${l}.${k} no UTC+8/Shanghai`);
    }
    assert.ok(copyFor(l).heroSub === c.heroSub);
  }
});

test('E1-06 ND static HTML keeps dictVersion:74 and UTC-safe skeleton hooks', () => {
  const html = fs.readFileSync(path.join(ROOT, 'daily/index.html'), 'utf8');
  assert.ok(html.includes('dictVersion:74'), 'dictVersion must stay 74');
  assert.ok(html.includes('id="dateLine"'), 'dateLine present');
  assert.ok(html.includes('id="dailyResetClock"'), 'dailyResetClock present');
  assert.ok(html.includes('id="heroSub"'), 'heroSub id present');
  assert.ok(html.includes('id="rankNote"'), 'rankNote id present');
  assert.ok(!html.includes('UTC+8'), 'static HTML no UTC+8');
  assert.ok(!html.includes('Shanghai day'), 'static HTML no Shanghai day');
});
