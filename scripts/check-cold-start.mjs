#!/usr/bin/env node
/**
 * ND 冷启动 CLS 与语言一致性门禁（零新增依赖，本地静态 dist + 无头 Chromium CDP）
 * ----------------------------------------------------------------
 * 背景：BD/MD 在 E0-03 已把冷启动 CLS <= 0.1 与冷启动语言回归接入 CI，ND 原先只有
 * scripts/e2e/i18n-coldstart.cjs（依赖外部 9222 浏览器、只测中文漏翻、未接 CI）。
 * 本脚本复用 scripts/touch-targets-core.mjs 的 startStaticServer / launchChrome /
 * parseTouchArgv（Node 22 内置 WebSocket，无第三方依赖），对本地构建产物 dist/ 实测：
 *   1. 冷启动 CLS <= --cls-max（默认 0.1，layout-shift buffered 观察、忽略 hadRecentInput）；
 *   2. 无 ?lang= 参数、干净 BrowserContext（禁缓存 + locale/navigator.language 覆盖）下：
 *      navigator.language 与 locale 一致、window.i18n.getLang() 与目标语言一致；
 *      home / lobby / daily 额外严格断言 document.documentElement.lang === lang；
 *      （对局页存在 design-system initI18n 与 i18n.js 异步写 html.lang 的已知现象，
 *        游戏对局页 html.lang 仅要求非空并如实记入报告，uiLang 与文本混杂仍严格断言。）
 *   3. 非英文页无英文残留（EN_ONLY 词典差分）、无裸 i18n key 泄漏、无 data-i18n 缺键，
 *      且 window.i18n 字典就绪（data-i18n-ready === 'true'）。
 *   4. 带 ?mode= 的对局页不得被重定向到大厅（防「测成大厅 DOM 却报对局页全绿」假阳性）。
 *
 * 负向自证（门禁非空转）：
 *   - `--inject-cls-stub`：页面就绪后向 body 顶部插入约 40% 视口高度的流内块并禁用
 *     overflow-anchor，制造确定性布局推挤，预期 exit 1（可用 `--page=home` 加速）；
 *   - `--cls-max=-1`：任何非负 CLS 都超预算，预期 exit 1。
 *
 * 常用参数：
 *   --dist-dir=<dir>      构建产物目录（默认 <repo>/dist）
 *   --base-url=<origin>   复用已启动的 preview/static server（默认本地自起 startStaticServer）
 *   --chrome=<bin>        Chromium 路径；环境变量依次兼容 CHROMIUM_PATH、
 *                         PUPPETEER_EXECUTABLE_PATH、CHROME_BIN，以及 /usr/bin/chromium 等常见路径
 *   --cls-max=<n>         CLS 预算阈值（默认 0.1）
 *   --settle-ms=<n>       页面 ready 后继续观察的墙钟毫秒（默认 2200）
 *   --page=<name>         只跑指定页面（逗号分隔，默认全部 5 页）
 *   --locale=<xx-YY>      只跑指定 locale（逗号分隔，默认全部 6 个 locale）
 *   --out=<file>          报告 JSON 路径（默认 cold-start-report.json；`--out=none` 关闭写文件）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome, parseTouchArgv } from './touch-targets-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLEEP = (ms) => new Promise((r) => setTimeout(r, ms));

export const DEFAULT_CLS_MAX = 0.1;

export const COLD_START_LOCALES = [
  { locale: 'en-US', lang: 'en' },
  { locale: 'zh-CN', lang: 'zh' },
  { locale: 'ja-JP', lang: 'ja' },
  { locale: 'es-ES', lang: 'es' },
  { locale: 'fr-FR', lang: 'fr' },
  { locale: 'de-DE', lang: 'de' },
];

export const COLD_START_PAGES = [
  {
    name: 'home',
    path: '/',
    ready: `document.readyState === 'complete' && document.querySelectorAll('a[href]').length > 10`,
    strictHtmlLang: true,
  },
  {
    name: '24-lobby',
    path: '/games/24-game/lobby/',
    ready: `document.readyState === 'complete'`,
    strictHtmlLang: true,
  },
  {
    name: '24-solo',
    path: '/games/24-game/?mode=solo',
    ready: `document.readyState === 'complete' && document.querySelectorAll('.card').length >= 4`,
    strictHtmlLang: false,
  },
  {
    name: 'sudoku-solo',
    path: '/games/sudoku/?mode=solo',
    ready: `document.readyState === 'complete' && !!document.getElementById('autoBtn')`,
    strictHtmlLang: false,
  },
  {
    name: 'daily',
    path: '/daily/',
    ready: `document.readyState === 'complete'`,
    strictHtmlLang: true,
  },
];

const ALLOW_TEXTS = [
  'NumeriDuel', 'MathDuel', 'BoardDuel', 'MemoryDuel', 'Duel', 'Elo', 'UTC', 'Shanghai',
  'English', '中文', '日本語', 'Español', 'Français', 'Deutsch', '24', 'Sudoku', 'Pyramid',
  'CSV', 'PWA', 'numeriduel.com', 'mathduel.games', 'Privacy', 'Contact', 'SOON',
];

/** Chromium 可执行文件解析：CLI override > CHROMIUM_PATH > PUPPETEER_EXECUTABLE_PATH > CHROME_BIN > 常见路径 */
export function resolveChromeBin(override = '', env = process.env, exists = (p) => fs.existsSync(p)) {
  const fromArgOrEnv = override || env.CHROMIUM_PATH || env.PUPPETEER_EXECUTABLE_PATH || env.CHROME_BIN || '';
  if (fromArgOrEnv) return String(fromArgOrEnv);
  for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']) {
    if (exists(p)) return p;
  }
  return 'google-chrome';
}

/** 计算「en 有而目标语言译文恰好与 en 不同源」的英文串白差分集合（同 i18n-coldstart.cjs 思路） */
export function buildEnOnlyList(enDict, locDict) {
  const pairs = [];
  const walk = (a, b, prefix) => {
    for (const [k, v] of Object.entries(a || {})) {
      if (v && typeof v === 'object') walk(v, (b && b[k]) || {}, `${prefix}${k}.`);
      else if (typeof v === 'string') pairs.push([v, b ? b[k] : undefined]);
    }
  };
  walk(enDict, locDict, '');
  const out = new Set();
  for (const [en, loc] of pairs) {
    if (typeof loc === 'string' && en !== loc && en.trim().length >= 4) out.add(en.trim().toLowerCase());
  }
  return out;
}

/** 纯策略判定：单条冷启动采样是否通过门禁，返回失败原因数组（空数组 = PASS） */
export function evaluateColdCase(sample, expected, opts = {}) {
  const clsMax = opts.clsMax !== undefined ? Number(opts.clsMax) : DEFAULT_CLS_MAX;
  const reasons = [];
  if (!sample || typeof sample !== 'object') return ['no_sample'];
  if (!sample.ready) reasons.push('ready_timeout');
  const cls = Number(sample.cls);
  if (!Number.isFinite(cls)) reasons.push('cls_missing');
  else if (cls > clsMax) reasons.push(`cls_exceeded:${cls}>${clsMax}`);

  if (sample.navLang !== expected.locale) reasons.push(`nav_lang_mismatch:${sample.navLang}!=${expected.locale}`);
  if (sample.uiLang !== expected.lang) reasons.push(`ui_lang_mismatch:${String(sample.uiLang)}!=${expected.lang}`);
  if (!sample.htmlLang) reasons.push('html_lang_empty');
  else if (expected.strictHtmlLang && sample.htmlLang !== expected.lang) {
    reasons.push(`html_lang_mismatch:${sample.htmlLang}!=${expected.lang}`);
  }

  const expectedPath = String(expected.pathOnly || expected.path || '').split('?')[0];
  if (expectedPath && sample.pathname !== expectedPath) reasons.push(`unexpected_redirect:${sample.pathname}!=${expectedPath}`);

  if (sample.i18nReady !== 'true') reasons.push(`i18n_not_ready:${String(sample.i18nReady)}`);
  if (expected.lang !== 'en') {
    if (Array.isArray(sample.bad) && sample.bad.length) reasons.push(`en_mix:${sample.bad.slice(0, 3).join('|')}`);
  }
  if (Array.isArray(sample.rawKeys) && sample.rawKeys.length) reasons.push(`raw_key_leak:${sample.rawKeys.slice(0, 3).join('|')}`);
  if (Array.isArray(sample.missingKeys) && sample.missingKeys.length) reasons.push(`missing_i18n_key:${sample.missingKeys.slice(0, 3).join('|')}`);
  return reasons;
}

function coldPageProbeSource(locale, enOnlyArr, injectClsStub) {
  const loc = JSON.stringify(locale);
  const clsProbe = [
    `try{Object.defineProperty(navigator,'language',{get:function(){return ${loc};},configurable:true});`,
    `Object.defineProperty(navigator,'languages',{get:function(){return [${loc},'en'];},configurable:true});}catch(e){}`,
    `window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();},true);`,
    `window.__coldCls={value:0,count:0};`,
    `try{new PerformanceObserver(function(list){for(const e of list.getEntries()){if(e.hadRecentInput)continue;window.__coldCls.value+=e.value;window.__coldCls.count++;}}).observe({type:'layout-shift',buffered:true});}catch(e){}`,
  ].join('\n');
  if (!injectClsStub) return clsProbe;
  // 负向对照专用桩：首屏稳定后插入大块流内元素并禁滚动锚定，确定性推高 CLS > 0.1
  return clsProbe + `\nwindow.addEventListener('load',function(){setTimeout(function(){try{var html=document.documentElement;html.style.overflowAnchor='none';document.body.style.overflowAnchor='none';var d=document.createElement('div');d.id='__coldClsStub';d.style.cssText='display:block;width:100%;height:'+Math.round(window.innerHeight*0.4)+'px;background:#f59e0b;';document.body.insertBefore(d,document.body.firstChild);}catch(e){}},700);},false);\n`;
}

function sampleExpr(enOnlyArr) {
  return `(() => {
    const ALLOW = new Set(${JSON.stringify(ALLOW_TEXTS)});
    const EN_ONLY = new Set(${JSON.stringify(enOnlyArr)});
    const KEYLIKE = /^[a-z][a-z0-9_]*(\\.[a-z0-9_]+)+$/i;
    const vis = (el) => {
      if (!el || el.closest('script,style,svg,noscript,template,[hidden],option')) return false;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const bad = [], rawKeys = [], missingKeys = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walk.nextNode())) {
      const t = (n.nodeValue || '').trim();
      if (!t || t.length < 3 || !vis(n.parentElement)) continue;
      if (KEYLIKE.test(t) && t.includes('_')) { rawKeys.push(t.slice(0, 60)); continue; }
      if (ALLOW.has(t)) continue;
      const low = t.toLowerCase();
      if (EN_ONLY.has(low)) { bad.push(t.slice(0, 60)); continue; }
      if (t.length >= 8) { for (const s of EN_ONLY) { if (s.length >= 12 && low.includes(s)) { bad.push(t.slice(0, 60)); break; } } }
    }
    const tFn = window.i18n && window.i18n.t;
    if (tFn) {
      const seen = new Set();
      document.querySelectorAll('[data-i18n],[data-i18n-html],[data-i18n-title],[data-i18n-aria-label],[data-i18n-placeholder]').forEach((el) => {
        for (const a of ['data-i18n','data-i18n-html','data-i18n-title','data-i18n-aria-label','data-i18n-placeholder']) {
          const k = el.getAttribute(a);
          if (!k || seen.has(k)) continue;
          seen.add(k);
          if (tFn(k) === k) missingKeys.push(k);
        }
      });
    }
    return {
      navLang: navigator.language,
      uiLang: window.i18n && window.i18n.getLang ? window.i18n.getLang() : null,
      htmlLang: document.documentElement.lang || '',
      i18nReady: document.documentElement.getAttribute('data-i18n-ready'),
      pathname: location.pathname,
      cls: Number(((window.__coldCls && window.__coldCls.value) || 0).toFixed(5)),
      bad: [...new Set(bad)].slice(0, 6),
      rawKeys: [...new Set(rawKeys)].slice(0, 6),
      missingKeys: [...new Set(missingKeys)].slice(0, 6),
    };
  })()`;
}

export async function runColdStartGate(opts = {}) {
  const t0 = Date.now();
  const startedAt = new Date().toISOString();
  const clsMax = opts.clsMax !== undefined ? Number(opts.clsMax) : DEFAULT_CLS_MAX;
  const settleMs = opts.settleMs !== undefined ? Number(opts.settleMs) : 2200;
  const pages = opts.pages || COLD_START_PAGES;
  const locales = opts.locales || COLD_START_LOCALES;
  const injectClsStub = !!opts.injectClsStub;
  const chromeBin = resolveChromeBin(opts.chrome || '', opts.env || process.env);

  let origin = String(opts.baseUrl || '').replace(/\/$/, '');
  let srv = null;
  if (!origin) {
    const distDir = path.resolve(opts.distDir || path.join(ROOT, 'dist'));
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      throw new Error(`缺少 dist/index.html (${distDir})，请先 pnpm build 或传 --base-url`);
    }
    srv = await startStaticServer(distDir);
    origin = srv.origin;
  }

  const distForDicts = path.resolve(opts.distDir || path.join(ROOT, 'dist'));
  const enDict = JSON.parse(fs.readFileSync(path.join(distForDicts, 'i18n', 'en.json'), 'utf8'));
  const enOnlyByLang = new Map();
  for (const { lang } of locales) {
    if (lang === 'en' || enOnlyByLang.has(lang)) continue;
    const locDict = JSON.parse(fs.readFileSync(path.join(distForDicts, 'i18n', `${lang}.json`), 'utf8'));
    enOnlyByLang.set(lang, [...buildEnOnlyList(enDict, locDict)]);
  }

  const chrome = await launchChrome(chromeBin);
  const cases = [];
  try {
    for (const { locale, lang } of locales) {
      for (const pg of pages) {
        const { browserContextId } = await chrome.cdp.send('Target.createBrowserContext');
        try {
          const { targetId } = await chrome.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
          const { sessionId } = await chrome.cdp.send('Target.attachToTarget', { targetId, flatten: true });
          await chrome.cdp.send('Page.enable', {}, sessionId);
          await chrome.cdp.send('Runtime.enable', {}, sessionId);
          await chrome.cdp.send('Network.enable', {}, sessionId);
          await chrome.cdp.send('Network.setCacheDisabled', { cacheDisabled: true }, sessionId);
          await chrome.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, sessionId);
          await chrome.cdp.send('Emulation.setLocaleOverride', { locale }, sessionId).catch(() => {});
          await chrome.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
            source: coldPageProbeSource(locale, enOnlyByLang.get(lang) || [], injectClsStub),
          }, sessionId);
          const evaluate = async (expression) => {
            const r = await chrome.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
            if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
            return r.result ? r.result.value : undefined;
          };
          await chrome.cdp.send('Page.navigate', { url: origin + pg.path }, sessionId);
          let ready = false;
          const rt0 = Date.now();
          while (Date.now() - rt0 < 10000) {
            try { if (await evaluate(pg.ready)) { ready = true; break; } } catch { /* navigation in progress */ }
            await SLEEP(150);
          }
          await SLEEP(settleMs);
          const m = await evaluate(sampleExpr(enOnlyByLang.get(lang) || []));
          const sample = { ...m, ready };
          const expected = { ...pg, locale, lang };
          const reasons = evaluateColdCase(sample, expected, { clsMax });
          const item = {
            page: pg.name,
            path: pg.path,
            locale,
            lang,
            ok: reasons.length === 0,
            cls: sample.cls,
            navLang: sample.navLang,
            uiLang: sample.uiLang,
            htmlLang: sample.htmlLang,
            i18nReady: sample.i18nReady,
            pathname: sample.pathname,
            badCount: (sample.bad || []).length,
            rawKeyCount: (sample.rawKeys || []).length,
            missingKeyCount: (sample.missingKeys || []).length,
            reasons,
          };
          cases.push(item);
          const tag = item.ok ? 'PASS' : 'FAIL';
          console.log(`[cold-start] ${tag} ${pg.name} ${locale} cls=${item.cls} navLang=${item.navLang} uiLang=${item.uiLang} htmlLang=${item.htmlLang}${reasons.length ? ' reasons=' + reasons.join(';') : ''}`);
        } finally {
          await chrome.cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
        }
      }
    }
  } finally {
    await chrome.close();
    if (srv) srv.server.close();
  }

  const failed = cases.filter((c) => !c.ok);
  const maxCls = cases.reduce((acc, c) => Math.max(acc, Number(c.cls) || 0), 0);
  const report = {
    gate: 'nd-cold-start-cls-lang',
    ok: cases.length > 0 && failed.length === 0,
    clsMax,
    injectClsStub,
    chrome: chromeBin,
    baseUrl: origin,
    startedAt,
    durationMs: Date.now() - t0,
    summary: { total: cases.length, passed: cases.length - failed.length, failed: failed.length },
    maxCls: Number(maxCls.toFixed(5)),
    cases,
  };
  return report;
}

export async function runColdStartCli(argv = process.argv.slice(2)) {
  // 复用 touch-targets-core 的 `--k=v` / `--k` 解析规则
  const argvObj = parseTouchArgv(argv);
  const splitList = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
  const pageNames = argvObj.page ? splitList(argvObj.page) : null;
  const localeIds = argvObj.locale ? splitList(argvObj.locale) : null;
  const pages = pageNames ? COLD_START_PAGES.filter((p) => pageNames.includes(p.name)) : COLD_START_PAGES;
  const locales = localeIds ? COLD_START_LOCALES.filter((l) => localeIds.includes(l.locale) || localeIds.includes(l.lang)) : COLD_START_LOCALES;
  const outArg = argvObj.out === undefined ? 'cold-start-report.json' : String(argvObj.out);

  let report;
  try {
    report = await runColdStartGate({
      distDir: argvObj['dist-dir'] ? String(argvObj['dist-dir']) : undefined,
      baseUrl: argvObj['base-url'] ? String(argvObj['base-url']) : undefined,
      chrome: argvObj.chrome ? String(argvObj.chrome) : undefined,
      clsMax: argvObj['cls-max'] !== undefined ? Number(argvObj['cls-max']) : DEFAULT_CLS_MAX,
      settleMs: argvObj['settle-ms'] !== undefined ? Number(argvObj['settle-ms']) : undefined,
      injectClsStub: !!argvObj['inject-cls-stub'],
      pages,
      locales,
    });
  } catch (err) {
    report = {
      gate: 'nd-cold-start-cls-lang',
      ok: false,
      error: String((err && err.stack) || err),
      startedAt: new Date().toISOString(),
      summary: { total: 0, passed: 0, failed: 0 },
    };
    console.error('[cold-start] ERROR', report.error);
  }

  if (outArg && outArg !== 'none') {
    const outPath = path.resolve(process.cwd(), outArg);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  const ok = report.ok === true;
  if (!report.error) {
    console.log(`[cold-start] ${ok ? 'PASS' : 'FAIL'} total=${report.summary.total} passed=${report.summary.passed} failed=${report.summary.failed} maxCls=${report.maxCls} clsMax=${report.clsMax} durationMs=${report.durationMs}`);
  }
  process.exitCode = ok ? 0 : 1;
  return report;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
  await runColdStartCli();
}
