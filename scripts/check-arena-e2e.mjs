#!/usr/bin/env node
/**
 * NumeriDuel Arena 浏览器门禁入口（E2-14 / E5-02）。
 * 默认或 --check-touch-targets：Apple HIG 非豁免触控热区 >=44x44 全矩阵门禁（E2-14）。
 * --suite=font-scale-landscape：200% 文本/整页缩放与 844x390 / 640x360 横屏压力门禁（E5-02）。
 * 用法：
 *   node scripts/check-arena-e2e.mjs --check-touch-targets
 *   node scripts/check-arena-e2e.mjs --suite=font-scale-landscape
 *   node scripts/check-arena-e2e.mjs --suite=font-scale-landscape --base-url=https://numeriduel.com --out=font-scale-landscape-report.json
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTouchTargetsCli } from './touch-targets-core.mjs';
import { runFontScaleLandscapeCli } from './font-scale-landscape-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argvList = process.argv.slice(2);
const suiteEq = argvList.find((a) => a.startsWith('--suite='));
const suiteIdx = argvList.indexOf('--suite');
const suiteVal = suiteEq ? suiteEq.slice('--suite='.length) : (suiteIdx >= 0 ? argvList[suiteIdx + 1] : '');

if (suiteVal === 'font-scale-landscape') {
  runFontScaleLandscapeCli({
    defaultSite: 'nd',
    defaultDistDir: path.join(ROOT, 'dist'),
  }).then((code) => process.exit(code)).catch((e) => { console.error('[font-scale-landscape] fatal:', e); process.exit(1); });
} else {
  runTouchTargetsCli({
    defaultSite: 'nd',
    defaultDistDir: path.join(ROOT, 'dist'),
  }).then((code) => process.exit(code)).catch((e) => { console.error('[touch-targets] fatal:', e); process.exit(1); });
}
