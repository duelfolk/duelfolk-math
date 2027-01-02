import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { playgroundShell } from './scripts/playground-html';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * NumeriDuel 前端构建
 * - 多页应用（MPA）：首页 + 每款游戏一个 HTML 入口，产出干净路径（/games/24-game/）
 * - 无运行时注入壳：所有样式/脚本在构建期确定，保证「线上 = 预览」
 */
export default defineConfig({
  root: '.',
  base: '/',
  plugins: [
    {
      // 生产环境未注入变量时，Vite 会保留 %VITE_XXX% 占位符，这里统一清掉
      name: 'strip-env-placeholders',
      transformIndexHtml(html) {
        return html.replace(/%VITE_[A-Z0-9_]+%/g, '');
      },
    },
    {
      // iOS 原生 APP 手感层：注入到 MPA 全部 HTML 入口。
      // 走 public/ 静态文件而非 import —— @tri-sites/design-system 是 file: 依赖，
      // pnpm 只在安装期快照 vendor 源码到 node_modules/.pnpm，改源码不生效。
      name: 'inject-ios-feel',
      transformIndexHtml(html) {
        return html.replace('</head>', '<link rel="stylesheet" href="/css/ios-feel.css"></head>');
      },
    },
    {
      // E4-01：Vite 对「入口私有 CSS + 共享纯 CSS chunk」会把入口私有 <link> 排在共享 <link> 之前，
      // 拆出 _shared/game-lobby.css 后会导致 24 lobby 私有规则先于共享规则、同优先级层叠反转。
      // 仅在逆序时把共享 <link> 移到对应私有 <link> 正前方；已正序的页面不改动。
      name: 'e401-shared-css-link-order',
      transformIndexHtml: {
        order: 'post',
        handler(html, ctx) {
          const assets = Object.values(ctx.bundle ?? {}).filter(
            (item) => item.type === 'asset' && item.fileName.endsWith('.css'),
          );
          const findTag = (chunkCssName: string): string | null => {
            const asset = assets.find((a: any) => (a.names || []).includes(chunkCssName)) as any;
            if (!asset) return null;
            const base = asset.fileName.replace(/^assets\//, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const m = html.match(new RegExp(`<link\\b[^>]*href="/assets/${base}"[^>]*>`));
            return m ? m[0] : null;
          };
          for (const [sharedName, privateName] of [
            ['game-lobby.css', '24-game-lobby.css'],
            ['match-sound.css', '24-game.css'],
          ]) {
            const sharedTag = findTag(sharedName);
            const privateTag = findTag(privateName);
            if (!sharedTag || !privateTag) continue;
            const iS = html.indexOf(sharedTag), iP = html.indexOf(privateTag);
            if (iS === -1 || iP === -1 || iS < iP) continue;
            html = html.replace(sharedTag, '');
            html = html.replace(privateTag, sharedTag + privateTag);
          }
          return html;
        },
      },
    },
    playgroundShell(),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      input: {
        home: resolve(here, 'index.html'),
        'zh-home': resolve(here, 'zh/index.html'),
        '24-game': resolve(here, 'games/24-game/index.html'),
        '24-game-lobby': resolve(here, 'games/24-game/lobby/index.html'),
        'sudoku-6x6': resolve(here, 'games/sudoku-6x6/index.html'),
        'sudoku-6x6-lobby': resolve(here, 'games/sudoku-6x6/lobby/index.html'),
        'sudoku': resolve(here, 'games/sudoku/index.html'),
        'sudoku-lobby': resolve(here, 'games/sudoku/lobby/index.html'),
        'sudoku-4x4': resolve(here, 'games/sudoku-4x4/index.html'),
        'sudoku-4x4-lobby': resolve(here, 'games/sudoku-4x4/lobby/index.html'),
        'equation-pyramid': resolve(here, 'games/equation-pyramid/index.html'),
        'equation-pyramid-lobby': resolve(here, 'games/equation-pyramid/lobby/index.html'),
        'worksheets': resolve(here, 'worksheets/index.html'),
        'daily': resolve(here, 'daily/index.html'),
        'me': resolve(here, 'me/index.html'),
        'shop': resolve(here, 'shop/index.html'),
      },
    },
  },
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
});
