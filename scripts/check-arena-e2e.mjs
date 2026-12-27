#!/usr/bin/env node
/**
 * NumeriDuel Arena 浏览器门禁入口（E2-14）。
 * 当前承载 --check-touch-targets（Apple HIG 非豁免触控热区 >=44x44 全矩阵门禁）。
 * 用法：
 *   node scripts/check-arena-e2e.mjs --check-touch-targets
 *   node scripts/check-arena-e2e.mjs --check-touch-targets --base-url=https://numeriduel.com --out=touch-targets-report.json
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTouchTargetsCli } from './touch-targets-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

runTouchTargetsCli({
  defaultSite: 'nd',
  defaultDistDir: path.join(ROOT, 'dist'),
}).then((code) => process.exit(code)).catch((e) => { console.error('[touch-targets] fatal:', e); process.exit(1); });
