/**
 * E4-03 · 24 点竞赛大厅 / 房间 / 聊天 / 档案 / 赛果弹层 UI 模块。
 * 保留全部 DOM id 与 Competition 流程，仅把视图与按钮绑定从主入口集中到这里，
 * 所有按钮统一使用 addEventListener（不再使用 .onclick 属性赋值）。
 */

import { toast } from '@tri-sites/design-system';
import { i18nT, i18nSafe } from '../_shared/i18n-t';
import { normalizeRoomCode, isValidRoomCode } from '../_shared/room-code';
import { openShareOverlay, renderQR } from './share';
import type { Competition, ChatMsg, RaceEntry } from './competition';
import type { Difficulty } from './engine';
import {
  chatBubbleHtml,
  chatDockHtml,
  pstatHtml,
  raceGameOverHtml,
  raceProgressListHtml,
  raceRoundResultHtml,
  roomPlayersHtml,
  tierOf,
} from './render';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

const RING_R = 20;
const RING_C = 2 * Math.PI * RING_R;
const genSession = () => Math.random().toString(36).slice(2, 10);

export type LobbyView = 'form' | 'join' | 'room';

export interface CompetitionUiDeps {
  setMode: (m: string) => void;
  compLeave: (silent: boolean) => void;
  onCompGameOver: () => void;
  getCombo: () => number;
  getDifficulty: () => Difficulty;
}

export function createCompetitionUi(comp: Competition, deps: CompetitionUiDeps) {
  let compRecon: { failed: boolean; seconds: number; text?: string } | null = null;

  function setCompRecon(state: { show: boolean; failed: boolean; seconds: number; text?: string }): void {
    const st = $('compStatus');
    if (!state.show) {
      compRecon = null;
      if (st) {
        if (comp.active) {
          st.setAttribute('data-live', '1');
          st.textContent = i18nSafe('mg.g24_room_live', { round: comp.round, total: comp.maxRounds });
        } else {
          st.removeAttribute('data-live');
          st.textContent = i18nSafe('mg.g24_room_idle');
        }
      }
      return;
    }
    compRecon = { failed: state.failed, seconds: state.seconds, text: state.text };
    if (!st) return;
    st.setAttribute('data-live', '1');
    st.textContent = state.text
      ? state.text
      : state.failed
        ? i18nT('mg.mp_reconnect_failed')
        : i18nT('mg.mp_reconnecting', { n: state.seconds });
  }

  function clearRecon(): void {
    compRecon = null;
  }

  function updateCompTimer(left: number): void {
    const secs = Math.max(0, Math.ceil(left));
    const frac = comp.timeLimit > 0 ? Math.max(0, Math.min(1, left / comp.timeLimit)) : 0;
    const ringFill = $('speedRingFill');
    if (ringFill) ringFill.setAttribute('stroke-dashoffset', String(RING_C * (1 - frac)));
    const ring = $('speedRing');
    if (ring) ring.classList.toggle('low', frac < 0.3);
    const rt = $('speedRingTxt');
    if (rt) rt.textContent = secs + 's';
    const bar = $('compTimer');
    if (bar) {
      const fill = bar.firstElementChild as HTMLElement | null;
      if (fill) fill.style.width = Math.max(0, frac * 100) + '%';
      bar.classList.toggle('low', frac < 0.3);
    }
    const st = $('compStatus');
    if (st && !compRecon) {
      st.textContent = comp.spectator
        ? i18nT('mg.g24_room_spectating')
        : i18nT('mg.g24_room_timer', { s: secs });
      if (comp.started) st.setAttribute('data-live', '1');
    }
  }

  function renderSpecBar(count: number): void {
    const el = $('specBar');
    if (!el) return;
    el.classList.toggle('hidden', !comp.spectator);
    el.innerHTML = comp.spectator
      ? `👀 <b>Spectating</b> — read-only view${count > 1 ? ` · ${count} watchers` : ''}`
      : '';
  }

  /* ─── 账号档案（头像 / 段位 / Elo / 金币） ─── */
  const profile = {
    avatar: null as string | null,
    nickname: null as string | null,
    elo: null as number | null,
    tier: null as string | null,
    coins: null as number | null,
    loaded: false,
  };

  function renderProfileChips(): void {
    document.querySelectorAll<HTMLElement>('[data-profile]').forEach((el) => {
      el.innerHTML = pstatHtml({ avatar: profile.avatar, name: profile.nickname || 'You', elo: profile.elo, tier: profile.tier });
    });
    const lm = $('lobbyMe');
    if (lm && comp.myName) {
      lm.innerHTML = pstatHtml({ avatar: profile.avatar, name: comp.myName, elo: profile.elo, tier: profile.tier });
    }
    document.querySelectorAll<HTMLElement>('[data-coins]').forEach((el) => {
      if (profile.coins == null) {
        el.classList.add('hidden');
        return;
      }
      el.classList.remove('hidden');
      el.innerHTML = `◆ <span>${profile.coins}</span>`;
    });
  }

  async function loadProfile(): Promise<void> {
    try {
      const res = await fetch('/api/account/me', { credentials: 'include' });
      if (res.ok) {
        const d: any = await res.json();
        profile.avatar = d?.avatar || d?.account?.active?.avatar || profile.avatar;
        profile.nickname = d?.nickname || profile.nickname;
        const r = d?.account?.ratings?.['24'] || d?.account?.ratings?.['24-game'];
        if (r && typeof r.elo === 'number') {
          profile.elo = r.elo;
          profile.tier = tierOf(r.elo).name;
        }
        profile.loaded = true;
        renderProfileChips();
      }
    } catch {
      /* 离线：不渲染身份条 */
    }
    try {
      const r2 = await fetch('/api/coins/me', { credentials: 'include' });
      if (r2.ok) {
        const c: any = await r2.json();
        if (c && c.authenticated && typeof c.coins === 'number') {
          profile.coins = c.coins;
          renderProfileChips();
        }
      }
    } catch {
      /* 未登录 / 网络失败：保持隐藏 */
    }
  }

  /* ─── 对局内聊天 ─── */
  let chatMsgs: ChatMsg[] = [];

  function renderChatLog(): void {
    document.querySelectorAll<HTMLElement>('[data-chat-log]').forEach((el) => {
      el.innerHTML = chatMsgs.map(chatBubbleHtml).join('');
      el.scrollTop = el.scrollHeight;
    });
  }

  function pushChat(m: ChatMsg): void {
    chatMsgs.push(m);
    if (chatMsgs.length > 60) chatMsgs = chatMsgs.slice(-60);
    renderChatLog();
  }

  function submitChatFrom(input: HTMLInputElement): void {
    const t = input.value.trim();
    if (!t) return;
    comp.sendChat(t);
    input.value = '';
  }

  function initChatDelegation(): void {
    document.addEventListener('click', (ev) => {
      const el = ev.target as HTMLElement;
      if (!el) return;
      const emoji = el.closest<HTMLElement>('[data-chat-emoji]');
      if (emoji) {
        comp.sendChat(emoji.dataset.chatEmoji || '');
        return;
      }
      const send = el.closest<HTMLElement>('[data-chat-send]');
      if (send) {
        const row = send.closest<HTMLElement>('.chat-input-row');
        const input = row?.querySelector<HTMLInputElement>('[data-chat-input]');
        if (input) submitChatFrom(input);
      }
    });
    document.addEventListener('keydown', (ev) => {
      const input = ev.target as HTMLInputElement;
      if (!input || !input.matches || !input.matches('[data-chat-input]')) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        submitChatFrom(input);
      }
    });
  }

  /* ─── Lobby 视图 ─── */
  const lobby = $('lobby')!;
  let raceMax = 99;
  let pendingRoomCode = '';

  function setLobbyView(view: LobbyView): void {
    lobby.dataset.view = view;
    const title = $('lobbyTitle');
    const desc = $('lobbyDesc');
    if (title) {
      title.textContent =
        view === 'room'
          ? i18nT('mg.shared_competition_room')
          : view === 'join'
            ? i18nT('mg.shared_join_competition')
            : i18nT('mg.lobby_title');
    }
    if (desc) {
      desc.textContent = view === 'join' ? i18nT('mg.shared_invite_note') : i18nT('mg.lobby_desc');
    }
    $('lobbyErr')!.textContent = '';
  }

  function openLobby(view: LobbyView = 'form'): void {
    lobby.classList.add('show');
    setLobbyView(view);
    const ni = $<HTMLInputElement>(view === 'join' ? 'joinName' : 'nameInput');
    if (ni) {
      if (comp.myName) ni.value = comp.myName;
      else {
        const s = localStorage.getItem('twentyfour_name');
        if (s) ni.value = s;
      }
    }
    if (view === 'join') {
      $('joinCodeOut')!.textContent = pendingRoomCode || '·····';
    } else if (pendingRoomCode) {
      const ji = $<HTMLInputElement>('joinInput');
      if (ji) ji.value = pendingRoomCode;
      $('joinRow')!.classList.remove('hidden');
    } else {
      $('joinRow')!.classList.add('hidden');
    }
  }

  const closeLobby = () => lobby.classList.remove('show');

  function highlightStartIfReady(): void {
    const sb = $<HTMLButtonElement>('startBtn');
    if (!sb) return;
    const full = Object.keys(comp.players).length >= 2;
    sb.classList.toggle('ready-pulse', !!full && !comp.started);
  }

  function roomInviteUrl(): string {
    return location.origin + location.pathname + '?room=' + encodeURIComponent(comp.room || '');
  }

  function renderRoomQr(): void {
    const img = $<HTMLImageElement>('roomQr');
    if (!img || !comp.room) return;
    img.onload = () => { delete img.dataset.fallback; };
    img.onerror = () => {
      if (img.dataset.fallback) return;
      img.dataset.fallback = '1';
      renderQR(img, roomInviteUrl());
    };
    delete img.dataset.fallback;
    img.src = '/api/qr?game=24&code=' + encodeURIComponent(comp.room) + '&size=220&cb=' + Date.now();
  }

  function showRoomView(): void {
    setLobbyView('room');
    $('roomCode')!.textContent = comp.room;
    renderRoomQr();
    renderRoomPlayers();
    highlightStartIfReady();
    const slot = $('lobbyChatSlot');
    if (slot && !$('lobbyChat')) {
      const box = document.createElement('div');
      box.id = 'lobbyChat';
      box.className = 'chat-dock';
      box.innerHTML = chatDockHtml('lobby');
      slot.appendChild(box);
    }
    renderChatLog();
    const mine = $('lobbyMe');
    if (mine) mine.innerHTML = pstatHtml({ avatar: profile.avatar, name: comp.myName || profile.nickname || 'You' });
  }

  function renderRoomPlayers(): void {
    const names = Object.keys(comp.players);
    const n = names.length;
    const list = $('roomPlayers');
    if (list) list.innerHTML = roomPlayersHtml({ players: comp.players, myName: comp.myName, isHost: comp.isHost });
    $('roomHint')!.textContent = comp.isHost
      ? i18nT('mg.g24_wait_host', { n })
      : i18nT('mg.g24_waiting_host', { n });
    const sb = $<HTMLButtonElement>('startBtn')!;
    sb.disabled = !(comp.isHost && n >= 2);
    sb.textContent = i18nT(n < 2 ? 'mg.shared_start_competition_2' : 'mg.shared_start_competition');
    highlightStartIfReady();
  }

  function renderRaceProgress(d: { doneCount?: number; total?: number; done?: RaceEntry[] }): void {
    const dn = $('raceDone');
    const tt = $('raceTotal');
    if (dn) dn.textContent = String(d.doneCount ?? comp.done ?? 0);
    if (tt) tt.textContent = String(d.total ?? comp.total ?? 0);
    const list = $('raceList');
    if (!list) return;
    const rows = d.done && d.done.length ? d.done : [];
    list.innerHTML = raceProgressListHtml(rows, comp.myName);
    list.scrollTop = 0;
  }

  function showRaceRoundResult(d: { round: number; ranking: RaceEntry[] }): void {
    const m = $('modal');
    if (m) m.innerHTML = raceRoundResultHtml(d, comp.myName);
    $('overlay')?.classList.add('show');
    window.setTimeout(() => {
      if (comp.active) $('overlay')?.classList.remove('show');
    }, 2200);
  }

  function renderRematchProgress(p?: { votes: number; total: number }): void {
    const btn = $<HTMLButtonElement>('goAgain');
    if (btn && comp.rematchVoted) {
      btn.disabled = true;
      btn.textContent = i18nT('mg.mp_rematch_waiting_btn');
    }
    const st = $('goRematchStatus');
    if (st) {
      st.textContent = p && p.total > 0
        ? i18nT('mg.mp_rematch_progress', { votes: p.votes, total: p.total })
        : i18nT('mg.mp_rematch_hint');
    }
  }

  function handleRematchStarted(): void {
    /* 关闭结算弹层并清投票提示；WS 保持连接，棋盘由随后的 new_round 重建 */
    $('overlay')?.classList.remove('show');
    const st = $('goRematchStatus');
    if (st) st.textContent = '';
  }

  function showRaceGameOver(d: { ranking: RaceEntry[]; elo?: (import('./competition').EloEntry)[] }): void {
    comp.active = false;
    deps.onCompGameOver();
    const canRematch = comp.canRematch;
    const { html, me } = raceGameOverHtml(d, { myName: comp.myName, displayCap: comp.displayCap, demo: comp.demo, canRematch });
    const rk = d.ranking || [];
    const m = $('modal');
    if (m) m.innerHTML = html;
    $('overlay')?.classList.add('show');
    $('goAgain')?.addEventListener('click', () => {
      if (canRematch) {
        if (comp.requestRematch()) renderRematchProgress();
        return;
      }
      $('overlay')?.classList.remove('show');
      openLobby();
    });
    $('goHome')?.addEventListener('click', () => {
      $('overlay')?.classList.remove('show');
      deps.setMode('practice');
    });
    $('goShare')?.addEventListener('click', () => {
      openShareOverlay(
        {
          competition: true,
          key: 'Competition',
          session: genSession(),
          solved: me ? me.solved || 0 : 0,
          total: rk.length,
          rank: me ? me.rank : 0,
        },
        deps.getCombo(),
      );
    });
  }

  function joinWith(rawName: string, rawCode: string): boolean {
    const name = (rawName || '').trim();
    if (!name) {
      $('lobbyErr')!.textContent = i18nT('mg.shared_enter_name');
      return false;
    }
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      $('lobbyErr')!.textContent = i18nT('mg.shared_invalid_code');
      return false;
    }
    comp.myName = name;
    localStorage.setItem('twentyfour_name', name);
    comp.setDifficulty(deps.getDifficulty());
    $('lobbyErr')!.textContent = '';
    pendingRoomCode = '';
    comp.joinRoom(code, name);
    return true;
  }

  function initRoomFromUrl(params: URLSearchParams): boolean {
    const size = parseInt(params.get('size') || '', 10);
    if ([2, 10, 25, 50, 99].includes(size)) {
      raceMax = size;
      comp.setRoomSize(size);
      const row = $('sizeRow');
      if (row) {
        [...row.children].forEach((ch) =>
          ch.classList.toggle('on', (ch as HTMLElement).dataset.max === String(size)),
        );
      }
    }
    const rc = (params.get('room') || '').trim().toUpperCase();
    if (rc) {
      pendingRoomCode = rc;
      const ji = $<HTMLInputElement>('joinInput');
      if (ji) ji.value = rc;
      return true;
    }
    return false;
  }

  function bindEvents(): void {
    $('enterBtn')?.addEventListener('click', () => openLobby());
    $('lobbyClose')?.addEventListener('click', closeLobby);
    $('joinToggle')?.addEventListener('click', () => {
      $('joinRow')!.classList.toggle('hidden');
      $<HTMLInputElement>('joinInput')?.focus();
    });
    $('sizeRow')?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.size-chip');
      if (!b) return;
      raceMax = parseInt(b.dataset.max || '99', 10) || 99;
      comp.setRoomSize(raceMax);
      [...$('sizeRow')!.children].forEach((c) => c.classList.toggle('on', c === b));
    });
    $('createBtn')?.addEventListener('click', () => {
      const name = ($<HTMLInputElement>('nameInput')?.value || '').trim();
      if (!name) {
        $('lobbyErr')!.textContent = i18nT('mg.gs_enter_name');
        return;
      }
      comp.myName = name;
      localStorage.setItem('twentyfour_name', name);
      comp.setRoomSize(raceMax);
      comp.setDifficulty(deps.getDifficulty());
      $('lobbyErr')!.textContent = '';
      comp.createRoom(name);
    });
    $('joinBtn')?.addEventListener('click', () => {
      joinWith($<HTMLInputElement>('nameInput')?.value || '', $<HTMLInputElement>('joinInput')?.value || '');
    });
    $('joinGo')?.addEventListener('click', () => {
      joinWith($<HTMLInputElement>('joinName')?.value || '', pendingRoomCode);
    });
    $('joinName')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $<HTMLButtonElement>('joinGo')?.click();
    });
    $('joinBack')?.addEventListener('click', () => {
      const ji = $<HTMLInputElement>('joinInput');
      if (ji && pendingRoomCode) ji.value = pendingRoomCode;
      $('joinRow')!.classList.remove('hidden');
      setLobbyView('form');
    });
    $('shareBtn')?.addEventListener('click', async () => {
      const url = roomInviteUrl();
      try {
        await navigator.clipboard.writeText(url);
        toast(i18nT('mg.gs_share_copied'));
      } catch {
        toast(url);
      }
    });
    $('copyCode')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(comp.room);
        toast(i18nT('mg.gs_room_copied') + ' ' + comp.room);
      } catch {
        toast(comp.room);
      }
    });
    $('leaveBtn')?.addEventListener('click', () => deps.compLeave(false));
    $('startBtn')?.addEventListener('click', () => comp.startRace());
  }

  initChatDelegation();
  void loadProfile();

  return {
    profile,
    setCompRecon,
    clearRecon,
    updateCompTimer,
    renderSpecBar,
    pushChat,
    renderChatLog,
    openLobby,
    closeLobby,
    showRoomView,
    renderRaceProgress,
    showRaceRoundResult,
    showRaceGameOver,
    renderRematchVote: renderRematchProgress,
    handleRematchStarted,
    hasPendingRoom: () => pendingRoomCode.length > 0,
    initRoomFromUrl,
    bindEvents,
  };
}

export type CompetitionUi = ReturnType<typeof createCompetitionUi>;
