/**
 * 数独家族竞赛适配器（sudoku / sudoku-6x6；killer-sudoku 对局页已下线，协议与 engine 保留）
 *
 * 双协议：
 * - CF DO：服务端推 sudoku_new_game{puzzle[,cages,size]}（E7-05 起开局/续玩帧不再下发 solution），客户端逐格 sendAction('sudoku_place',...)，DO 权威校验
 *   E8-04 起非 practice DO 盘带 independent:true：每人独立盘 + 本地冲突轻提示 + 静默 sudoku_place 草稿 + 填满无冲突自动 sudoku_submit。
 * - SV 中继：服务端推 puzzle{puzzle[,cages]}，客户端本地解出 → shell.relaySubmit()，SV 仅计时
 *
 * 数独走 SV 时必须本地校验「无冲突」（即每行/列/宫格不重复 + 已填格=solution）；不能像 np 那样逐格上报
 * （SV 限流 20/60s，逐格上报必触发）。gameType 走 `equation-pyramid` 同名 gameType 直转。
 */
import type { MpAdapter, RoundCtx, MpShell } from '../mp-client';
import { generatePuzzle as genSudoku9 } from '../../sudoku/engine';
import { generatePuzzle as genSudoku6 } from '../../sudoku-6x6/engine';
import { generatePuzzle as genSudoku4 } from '../../sudoku-4x4/engine';
import { generateKiller } from '../../killer-sudoku/engine';
import { isClassroom, reportRound } from '../teacher-track';
import { i18nT } from '../i18n-t';

export interface SudokuAdapterOpts {
  gameType: string;        // 'sudoku' | 'sudoku-6x6' | 'sudoku-4x4' | 'killer-sudoku'
  label: string;
  size: 9 | 6 | 4;
  isKiller?: boolean;
  difficulty?: string;
  rounds?: number;
  timeLimit?: number;
}

const MAX_BY_SIZE: Record<number, number> = { 9: 9, 6: 6, 4: 4 };
/* 宫形状（行 × 列）：4×4 = 2×2，6×6 = 2×3，9×9 = 3×3 */
const BOX_SHAPE: Record<number, { r: number; c: number }> = {
  4: { r: 2, c: 2 },
  6: { r: 2, c: 3 },
  9: { r: 3, c: 3 },
};

/**
 * E8-04 纯函数：返回参与「行/列/宫重复」的所有格子下标集合（只读本地已填数字，不看答案）。
 * 宫形状严格沿用 BOX_SHAPE（4=2×2、6=2×3 即 2 行 3 列、9=3×3），空格 0 不参与判重。
 */
export function findSudokuConflicts(gridArr: number[], size: number): Set<number> {
  const shape = BOX_SHAPE[size] || BOX_SHAPE[9];
  const bad = new Set<number>();
  const checkGroup = (indices: number[]) => {
    const byVal = new Map<number, number[]>();
    for (const idx of indices) {
      const v = gridArr[idx] || 0;
      if (!v) continue;
      const list = byVal.get(v);
      if (list) list.push(idx); else byVal.set(v, [idx]);
    }
    for (const list of byVal.values()) {
      if (list.length > 1) for (const idx of list) bad.add(idx);
    }
  };
  for (let r = 0; r < size; r++) {
    const idxs: number[] = [];
    for (let c = 0; c < size; c++) idxs.push(r * size + c);
    checkGroup(idxs);
  }
  for (let c = 0; c < size; c++) {
    const idxs: number[] = [];
    for (let r = 0; r < size; r++) idxs.push(r * size + c);
    checkGroup(idxs);
  }
  for (let br = 0; br < size; br += shape.r) {
    for (let bc = 0; bc < size; bc += shape.c) {
      const idxs: number[] = [];
      for (let r = br; r < br + shape.r; r++) for (let c = bc; c < bc + shape.c; c++) idxs.push(r * size + c);
      checkGroup(idxs);
    }
  }
  return bad;
}

export function createSudokuAdapter(opts: SudokuAdapterOpts): MpAdapter {
  let grid: number[] = [];
  let puzzle: number[] = [];
  let solution: number[] = [];      // SV 中继本地校验用完整解；DO 模式 payload.solution 可缺省（已去答案），缺省落 [] 且 DO 点击/判分不读它
  let cells: HTMLElement[] = [];
  let noteFlashTimer: any = null;
  const myName = () => (typeof localStorage !== 'undefined' ? localStorage.getItem('mp_name') || '' : '');

  const render = (boardEl: HTMLElement, shell: MpShell, size: number, cages?: any) => {
    const max = MAX_BY_SIZE[size] || 9;
    /* 🔴 修复 (2026-10-28 审计 P1)：宫形状不能只用一个数字描述。
       6×6 引擎的宫是 **2 行 × 3 列**（sudoku-6x6/engine.ts: boxOf = floor(r/2)*2 + floor(c/3)），
       原实现按 2×2 处理 → ① 漏判同宫冲突（如 (0,2) 与 (1,0) 真实同宫却检测不到），
       非房主可能拿非法盘交卷；② 宫线画在第 1/3 列后（正确应只在第 2 列后）。
       9×9 = 3×3，4×4 = 2×2。 */
    const shape = BOX_SHAPE[size] || BOX_SHAPE[9];
    const boxR = shape.r, boxC = shape.c;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:grid;grid-template-columns:repeat(' + size + ',1fr);gap:2px;width:min(420px,86vw);background:#E5E7EB;padding:4px;border-radius:10px';
    cells = [];
    const checkWin = () => {
      /* relay 模式：所有空格已填 + 全部匹配 solution（不依赖题面冲突检测，因 solution 唯一）
         比 sudoku 引擎的冲突检查更严格；solution 是房主出题时本地引擎生成、自带唯一解 */
      if (!shell.relay) return;
      if (solution.length !== grid.length) {
        /* 非房主中继：广播题面不带答案（solution=[]）→ 本地按「填满 + 行/列/宫无冲突」判定。
           原实现在此永远 return，导致非房主永远无法交卷、每回合只能等超时（P0，2026-09-26 e2e 发现）。
           SV 仅计时，submit_answer 本就信任客户端声明，此处按同信任级放行 */
        if (grid.length !== size * size || grid.some((v) => !v)) return;
        if (hasConflict()) return;
        shell.relaySubmit();
        return;
      }
      for (let i = 0; i < grid.length; i++) {
        if (!grid[i] || grid[i] !== solution[i]) return;
      }
      shell.relaySubmit();
    };
    /* 行/列/宫无重复检查（宫按 boxR × boxC 形状遍历） */
    const hasConflict = () => {
      for (let r = 0; r < size; r++) {
        const seen = new Set<number>();
        for (let c = 0; c < size; c++) { const v = grid[r * size + c]; if (!v) continue; if (seen.has(v)) return true; seen.add(v); }
      }
      for (let c = 0; c < size; c++) {
        const seen = new Set<number>();
        for (let r = 0; r < size; r++) { const v = grid[r * size + c]; if (!v) continue; if (seen.has(v)) return true; seen.add(v); }
      }
      for (let br = 0; br < size; br += boxR) {
        for (let bc = 0; bc < size; bc += boxC) {
          const seen = new Set<number>();
          for (let r = br; r < br + boxR; r++) for (let c = bc; c < bc + boxC; c++) { const v = grid[r * size + c]; if (!v) continue; if (seen.has(v)) return true; seen.add(v); }
        }
      }
      return false;
    };
    /* E8-04 独立盘：本人输入态着色 + 本地行/列/宫重复红框提示（不阻断、不改题面格样式） */
    const paintOwnCells = (): Set<number> => {
      const bad = findSudokuConflicts(grid, size);
      for (let i = 0; i < size * size; i++) {
        const cell = cells[i];
        if (!cell || puzzle[i]) continue;
        if (bad.has(i)) {
          cell.style.background = '#FEF2F2';
          cell.style.color = '#B91C1C';
          cell.style.outline = '2px solid #EF4444';
          cell.style.outlineOffset = '-2px';
        } else if (grid[i]) {
          cell.style.background = '#EFF6FF';
          cell.style.color = '#1D4ED8';
          cell.style.outline = 'none';
          cell.style.outlineOffset = '';
        } else {
          cell.style.background = '#F9FAFB';
          cell.style.color = '#B45309';
          cell.style.outline = 'none';
          cell.style.outlineOffset = '';
        }
      }
      return bad;
    };
    for (let i = 0; i < size * size; i++) {
      const cell = document.createElement('div');
      const r = Math.floor(i / size), c = i % size;
      const br = c % boxC === boxC - 1 && c !== size - 1;
      const bb = r % boxR === boxR - 1 && r !== size - 1;
      cell.style.cssText = 'aspect-ratio:1;display:flex;align-items:center;justify-content:center;font-size:' + (size === 4 ? 28 : size === 6 ? 22 : 18) + 'px;font-weight:700;border-radius:5px;' +
        (br ? 'border-right:2px solid #9CA3AF;' : '') + (bb ? 'border-bottom:2px solid #9CA3AF;' : '') +
        (puzzle[i] ? 'background:#F3F4F6;color:#9CA3AF;' : 'background:#F9FAFB;color:#B45309;cursor:pointer;');
      cell.dataset.i = String(i);
      if (puzzle[i]) cell.textContent = String(puzzle[i]);
      else if (grid[i]) cell.textContent = String(grid[i]);
      if (!puzzle[i]) {
        cell.addEventListener('click', () => {
          const cur = grid[i] || 0;
          const nv = ((cur + 1) % (max + 1));
          grid[i] = nv;
          cell.textContent = nv ? String(nv) : '';
          if (shell.relay) {
            // SV 中继路径：不发逐格，只本地判定胜负
            checkWin();
            return;
          }
          // DO 路径：逐格 sudoku_place（独立盘下作为静默草稿同步，含擦除 value:0）
          shell.sendAction({ type: 'sudoku_place', index: i, value: nv });
          if (independentMode) {
            const bad = paintOwnCells();
            if (bad.size > 0) {
              notifyPractice(shell, i18nT('mg.mp_sudoku_indep_conflict'), 'warn');
            } else if (grid.every((v) => !!v)) {
              // 全部非题面格已填且本地无重复 → 自动整盘提交验算
              shell.sendAction({ type: 'sudoku_submit', grid: grid.slice() });
              notifyPractice(shell, i18nT('mg.mp_sudoku_indep_checking'), 'ok');
            } else {
              clearPracticeNote(shell);
            }
          }
        });
      }
      if (opts.isKiller && cages && cages[r] && cages[r][c]) {
        cell.style.position = 'relative';
        const tag = document.createElement('span');
        tag.style.cssText = 'position:absolute;top:1px;left:3px;font-size:9px;color:#6B7280';
        tag.textContent = String(cages[r][c]);
        cell.appendChild(tag);
      }
      cells.push(cell);
      wrap.appendChild(cell);
    }
    boardEl.innerHTML = '';
    boardEl.appendChild(wrap);
    const hint = document.createElement('p');
    hint.style.cssText = 'color:#6B7280;font-size:12px;margin-top:10px;text-align:center';
    hint.textContent = i18nT('mg.mp_sudoku_tap_hint', {
      max,
      rule: i18nT(shell.relay ? 'mg.mp_sudoku_relay_rule' : 'mg.mp_sudoku_grid_rule'),
    });
    boardEl.appendChild(hint);
    if (independentMode) paintOwnCells();
  };

  /* 老师端学情：数独 competition 是「全班同一张盘」（服务端广播同一 puzzle，
     谁先填满谁触发结束），没有 per-round ranking 可依赖 —— 故改用「本人填对 /
     填错格数」作为口径，整盘结束（sudoku_game_over）时上报一次。 */
  let clsRight = 0;
  let clsWrong = 0;
  let clsStart = 0;

  /* practice 房间：同一道题、每人一张盘。此标记决定是否还要把别人的落子
     画到自己盘上 —— 共享盘时代靠广播别人的 index 来同步，练习房必须关掉。 */
  let practiceMode = false;
  /* E8-04 非 practice 独立盘标记：仅当开局/恢复帧 explicit independent:true 且非 practice、非 relay 时为真 */
  let independentMode = false;

  const fmtMs = (ms: number): string => (Number(ms) > 0 ? (Number(ms) / 1000).toFixed(1) + 's' : '0s');

  /** 在牌桌上方贴一条轻量提示（所有提示场景复用同一个 .md-practice-note 节点，避免刷屏） */
  const notifyPractice = (shell: any, text: string, tone: 'ok' | 'warn' | 'error'): void => {
    try {
      if (noteFlashTimer) { clearTimeout(noteFlashTimer); noteFlashTimer = null; }
      const boardEl = shell && (shell as any).boardEl;
      if (!boardEl || !boardEl.parentElement) return;
      let el = boardEl.parentElement.querySelector('.md-practice-note') as HTMLElement | null;
      if (!el) {
        el = document.createElement('div');
        el.className = 'md-practice-note';
        boardEl.parentElement.insertBefore(el, boardEl);
      }
      el.textContent = text;
      el.dataset.tone = tone;
      const toneCss = tone === 'ok'
        ? 'background:#ECFDF5;color:#047857'
        : tone === 'error'
          ? 'background:#FEF2F2;color:#B91C1C;box-shadow:0 0 0 3px rgba(239,68,68,.45)'
          : 'background:#FFFBEB;color:#B45309';
      el.setAttribute('style',
        'display:block;margin:8px 0;padding:9px 12px;border-radius:10px;font-weight:700;font-size:.85rem;' + toneCss);
      if (tone === 'error') {
        // 提交被拒：短暂醒目红框光晕后恢复柔和底色，节点保留不刷屏
        noteFlashTimer = setTimeout(() => {
          noteFlashTimer = null;
          try { if (el && el.dataset.tone === 'error') el.style.boxShadow = 'none'; } catch { /* ignore */ }
        }, 1500);
      }
    } catch { /* ignore */ }
  };

  const clearPracticeNote = (shell: any): void => {
    try {
      if (noteFlashTimer) { clearTimeout(noteFlashTimer); noteFlashTimer = null; }
      const boardEl = shell && shell.boardEl;
      if (!boardEl || !boardEl.parentElement) return;
      const el = boardEl.parentElement.querySelector('.md-practice-note') as HTMLElement | null;
      if (el) {
        el.textContent = '';
        el.dataset.tone = '';
        el.setAttribute('style', 'display:none');
      }
    } catch { /* ignore */ }
  };

  const syncShellPlayers = (shell: any, players: unknown): void => {
    if (!Array.isArray(players)) return;
    try {
      if (shell && typeof shell.syncPlayersScores === 'function') shell.syncPlayersScores(players);
    } catch { /* ignore */ }
  };

  return {
    gameType: opts.gameType,
    label: opts.label,
    difficulty: opts.difficulty,
    rounds: opts.rounds,
    timeLimit: opts.timeLimit,
    makeDemoPuzzle() {
      // DEMO：复用真实引擎出题（本地预览），避免「随机填充 + solution==puzzle 未校验唯一解」产出无解/多解题（PROB-44-1）。
      const rng = Math.random;
      let pz: any;
      if (opts.isKiller) {
        pz = generateKiller(opts.difficulty as any || 'standard', rng);
      } else if (opts.size === 4) {
        pz = genSudoku4(rng);
      } else if (opts.size === 6) {
        pz = genSudoku6(opts.difficulty as any || 'standard', rng);
      } else {
        pz = genSudoku9(opts.difficulty as any || 'standard', rng);
      }
      const puzzle: number[] = pz.puzzle.slice();
      const cages = (opts.isKiller && pz.cages) || null;
      return { puzzle, solution: pz.solution.slice(), cages, size: opts.size, isKiller: !!opts.isKiller };
    },
    /* SV 中继出题：复用前端真实引擎，**把 solution 注入 payload._solution** 供 renderRound
       解锁本地校验（但 set_puzzle 上报时仅发 puzzle + cages，**不**带 solution 字段） */
    makeRacePuzzle(_round: number) {
      const rng = Math.random;
      let pz: any;
      if (opts.isKiller) {
        pz = generateKiller(opts.difficulty as any || 'standard', rng);
      } else if (opts.size === 4) {
        pz = genSudoku4(rng);
      } else if (opts.size === 6) {
        pz = genSudoku6(opts.difficulty as any || 'standard', rng);
      } else {
        pz = genSudoku9(opts.difficulty as any || 'standard', rng);
      }
      const puzzle: number[] = pz.puzzle.slice();
      const cages = (opts.isKiller && pz.cages) || null;
      /* 房主侧先把 _solution 写入自身内存；set_puzzle 上报时仅携带 puzzle + cages，
         房主的"自己渲染"也会走 renderRound → 填入 solution。SV 服务端 payload 经 JSON.parse(JSON.stringify)
         后 _solution 也会保留在内存中（set_puzzle 处使用 deep clone）；OK，因为房主本地就持有，不算泄密 */
      return { puzzle, _solution: pz.solution.slice(), cages, size: opts.size, isKiller: !!opts.isKiller };
    },
    renderRound(payload: any, _ctx: RoundCtx, boardEl: HTMLElement, shell: MpShell) {
      practiceMode = !!(payload && payload.practice);
      independentMode = !!(payload && payload.independent && !practiceMode && !(shell && shell.relay));
      clearPracticeNote(shell);
      if (payload && payload.waiting) {
        independentMode = false;
        boardEl.innerHTML = `<p style="color:#6B7280;text-align:center;padding:40px 0">${i18nT('mg.mp_sudoku_waiting_host')}</p>`;
        return;
      }
      puzzle = (payload.puzzle && payload.puzzle.flat) ? payload.puzzle.flat() : (Array.isArray(payload.puzzle) ? payload.puzzle : new Array(opts.size * opts.size).fill(0));
      // SV 中继模式没有自带 solution，需由房主记下（payload._solution 是 makeRacePuzzle 注入的；不显式发给服务端）；
      // DO 模式 E7-05 后开局/续玩帧无 solution → 落入 else 置 solution=[]，DO 作答与点击逻辑均不依赖它
      if (payload && Array.isArray(payload._solution)) {
        solution = payload._solution.slice();
      } else if (payload && payload.solution && Array.isArray(payload.solution.puzzle) === false && Array.isArray(payload.solution)) {
        solution = payload.solution.slice();
      } else {
        solution = [];
      }
      grid = puzzle.slice();
      /* E8-04 重连/续玩恢复：优先用本人 draftGrid 初始化草稿，强制题面格以 puzzle 为准；
         draftGrid 缺失、长度不符或含非法数字时回退 puzzle.slice() */
      const total = opts.size * opts.size;
      const maxVal = MAX_BY_SIZE[opts.size] || 9;
      if (independentMode && Array.isArray(payload.draftGrid) && payload.draftGrid.length === total
          && payload.draftGrid.every((v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= maxVal)) {
        grid = payload.draftGrid.map((v: number, i: number) => (puzzle[i] ? puzzle[i] : v));
      }
      const cages = payload.cages || (payload.solution && payload.solution.cages);
      render(boardEl, shell, opts.size, cages);
    },
    onMessage(msg: any, _shell: MpShell): boolean {
      if (msg.type === 'sudoku_new_game' || msg.type === 'sudoku_new_round') {
        // 新一盘：重置本盘统计与独立盘标记；返回 false 让外壳 handleRoundMsg 兜底渲染
        independentMode = !!(msg.independent && !msg.practice && !(_shell as any).relay);
        clsRight = 0; clsWrong = 0; clsStart = Date.now();
        return false;
      }
      if (msg.type === 'sudoku_placed') {
        /* 独立盘下服务端不再逐格广播；混合期若收到残留 sudoku_placed 也绝不画到本人盘上。
           practice 本人统计 / classroom 对错计数逻辑保持原样。 */
        if (!independentMode) {
          const i = msg.index ?? (msg.row != null && msg.col != null ? msg.row * opts.size + msg.col : -1);
          if (i >= 0 && cells[i]) {
            const v = msg.value || 0;
            /* practice（每人一张盘）时别人填的格子与自己这张盘无关，
               再画上来只会把对方的错误答案灌进本地 grid —— 这里必须挡住。 */
            if (msg.player && msg.player !== myName() && !practiceMode) {
              cells[i].textContent = v ? String(v) : '';
              cells[i].style.color = '#16A34A';
              grid[i] = v;
            }
          }
        }
        // 老师端：统计本人填格对错（`correct` 由服务端权威判定，客户端无法虚报）
        if (isClassroom() && msg.player && msg.player === myName()) {
          if (msg.correct) clsRight++;
          else clsWrong++;
        }
        return true;
      }
      /* E8-04 整盘验算未通过：仅单发本人的通用失败帧（无格子字段），
         不弹大结算层、不清棋盘，复用单节点轻提示并给短暂醒目样式。 */
      if (msg.type === 'sudoku_submit_reject') {
        notifyPractice(_shell, i18nT('mg.mp_sudoku_indep_reject'), 'error');
        return true;
      }
      /* ── 每人一张盘：本盘做完 / 本盘超时（服务端按考生各自的 deadline 判）──
         消息是单发给本人的，round 是本人这盘的序号（房间 round 只代表批次）。 */
      if (msg.type === 'sudoku_board_done' || msg.type === 'sudoku_board_timeout') {
        const solved = msg.type === 'sudoku_board_done';
        const wrong = Number(msg.wrong || 0);
        notifyPractice(_shell,
          solved
            ? i18nT('mg.mp_sudoku_board_done', {
              round: Number(msg.round || 1),
              max: Number(msg.maxRounds || 0),
              time: fmtMs(msg.timeMs),
              wrong: wrong ? i18nT('mg.mp_sudoku_board_wrong', { n: wrong }) : '',
            })
            : i18nT('mg.mp_sudoku_board_timeout', {
              round: Number(msg.round || 1),
              max: Number(msg.maxRounds || 0),
            }),
          solved ? 'ok' : 'warn');
        if (isClassroom() && (_shell as any).room) {
          reportRound(String((_shell as any).room), {
            round: Number(msg.round || 1),
            solved,
            duration_ms: Number(msg.timeMs || 0),
            wrong,
            ops: [],
          });
        }
        clsRight = 0; clsWrong = 0; clsStart = Date.now();
        return true;
      }

      /* 本人已做完全部盘 —— 房间还没结束（同学在继续），提示等待即可 */
      if (msg.type === 'sudoku_all_done') {
        notifyPractice(_shell, i18nT('mg.mp_sudoku_all_done'), 'ok');
        return true;
      }

      if (msg.type === 'sudoku_timeout') {
        // 回合超时复盘帧：同步轮末比分（若带 players），复用既有 timeout 词条给过渡反馈；不把复盘 solution 写入进行中状态
        syncShellPlayers(_shell, msg.players);
        notifyPractice(_shell, i18nT('mg.mp_sudoku_board_timeout', {
          round: Number(msg.round || (_shell as any).round || 1),
          max: Number(msg.maxRounds || (_shell as any).maxRounds || 0),
        }), 'warn');
        return true;
      }

      if (msg.type === 'sudoku_game_over') {
        if (isClassroom() && (_shell as any).room) {
          reportRound(String((_shell as any).room), {
            round: Number(((_shell as any).round) || 1),
            solved: clsRight > 0,
            duration_ms: clsStart ? Date.now() - clsStart : 0,
            wrong: clsWrong,
            ops: [],
          });
        }
        clsRight = 0; clsWrong = 0; clsStart = 0;
        /* 单盘完成但房间 3s 后还要开下一盘：不能弹大结算层（showGameOver 会挡下一盘），
           且 mp-client isRoundStart 不含 sudoku_game_over（返回 false 会被静默忽略）。
           这里返回 true 消费掉，用棋盘上方轻量 note 给出胜负/平局与下一盘过渡反馈。
           注意：只读 winner/winnerName/players，绝不把复盘 solution 写回局部 solution。 */
        syncShellPlayers(_shell, msg.players);
        const players = Array.isArray(msg.players) ? msg.players : [];
        const me = myName() || String((_shell as any).myName || '');
        const selfIdx = players.findIndex((p: any) => p && p.name === me);
        const isDraw = msg.winner === 'draw' || msg.winner === -1;
        const isSelfWin = !isDraw && (
          (me && msg.winnerName && msg.winnerName === me)
          || (selfIdx >= 0 && (msg.winner === 0 || msg.winner === 1) && Number(msg.winner) === selfIdx)
        );
        const head = isDraw
          ? i18nT('status.draw')
          : isSelfWin
            ? i18nT('mg.mp_you_won_short')
            : i18nT('player.opp') + (msg.winnerName ? ': ' + String(msg.winnerName) : '');
        notifyPractice(_shell, head + ' · ' + i18nT('mg.shared_keep_playing'), isSelfWin ? 'ok' : 'warn');
        return true;
      }
      return false;
    },
    dispose() {
      if (noteFlashTimer) { clearTimeout(noteFlashTimer); noteFlashTimer = null; }
    },
  };
}
