/**
 * pwa-install-nudge.ts · T9 结算页非阻断 PWA 安装提示（NumeriDuel）
 * 条件：非 standalone、完成 >=1 局（出现真实结算特征节点）、非邀请落地、30 天内未主动关闭。
 * 无 beforeinstallprompt 时只给浏览器路径说明，绝不渲染假安装按钮或自动 prompt()。
 */

export const PWA_INSTALL_DISMISS_KEY = 'arena-pwa-install-dismissed-at';
export const PWA_INSTALL_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;

export type InstallLang = 'en' | 'zh' | 'ja' | 'es' | 'fr' | 'de';

export function normalizeInstallLang(raw: unknown): InstallLang {
  const s = String(raw || '').trim().toLowerCase().slice(0, 2);
  return s === 'zh' || s === 'ja' || s === 'es' || s === 'fr' || s === 'de' ? s : 'en';
}

export function isIosDevice(nav: { userAgent?: string; platform?: string; maxTouchPoints?: number } | null | undefined): boolean {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  return String(nav.platform || '') === 'MacIntel' && Number(nav.maxTouchPoints || 0) > 1;
}

export function isStandaloneMode(win: any): boolean {
  if (!win) return false;
  try {
    if (win.navigator && win.navigator.standalone === true) return true;
  } catch { /* noop */ }
  try {
    return typeof win.matchMedia === 'function' && Boolean(win.matchMedia('(display-mode: standalone)').matches);
  } catch {
    return false;
  }
}

export function isProtectedInviteLanding(loc: { search?: string; pathname?: string } | null | undefined): boolean {
  if (!loc) return true;
  try {
    const q = new URLSearchParams(String(loc.search || ''));
    if (q.has('room') || q.has('c')) return true;
    if (String(loc.pathname || '').startsWith('/j/')) return true;
    if (q.get('arena') === '0') return true;
    return false;
  } catch {
    return true;
  }
}

export function isDismissedRecently(dismissedAt: number | null | undefined, now: number, windowMs = PWA_INSTALL_DISMISS_MS): boolean {
  if (typeof dismissedAt !== 'number' || !Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
  const delta = now - dismissedAt;
  return delta < windowMs;
}

export interface ShouldShowInstallInput {
  standalone: boolean;
  protectedLanding: boolean;
  completedGames: number;
  dismissedAt?: number | null;
  now: number;
  installedThisSession?: boolean;
}

export function shouldShowInstallPrompt(input: ShouldShowInstallInput): boolean {
  if (input.standalone || input.protectedLanding || input.installedThisSession) return false;
  if (!(input.completedGames >= 1)) return false;
  if (isDismissedRecently(input.dismissedAt, input.now)) return false;
  return true;
}

export interface InstallNudgeCopy {
  message: string;
  actionLabel: string;
  closeLabel: string;
  regionLabel: string;
}

const PITCH_MAP: Record<InstallLang, string> = {
  en: 'Add NumeriDuel to your home screen for a faster, full-screen launch.',
  zh: '把 NumeriDuel 添加到主屏幕，随时全屏快速开局。',
  ja: 'NumeriDuel をホーム画面に追加して、すぐに全画面で起動できます。',
  es: 'Añade NumeriDuel a tu pantalla de inicio para abrirlo a pantalla completa.',
  fr: 'Ajoutez NumeriDuel à votre écran d’accueil pour un lancement plein écran.',
  de: 'NumeriDuel zum Startbildschirm hinzufügen – direkt im Vollbild spielen.',
};

const HINT_MAP: Record<InstallLang, string> = {
  en: 'Tip: use your browser menu and choose “Add to Home screen” to install.',
  zh: '提示：可通过浏览器菜单选择“添加到主屏幕”安装。',
  ja: 'ヒント：ブラウザのメニューから「ホーム画面に追加」を選択してください。',
  es: 'Consejo: usa el menú del navegador y elige «Añadir a pantalla de inicio».',
  fr: 'Astuce : ouvrez le menu du navigateur puis « Ajouter à l’écran d’accueil ».',
  de: 'Tipp: Im Browser-Menü „Zum Startbildschirm hinzufügen“ wählen.',
};

const IOS_HINT_MAP: Record<InstallLang, string> = {
  en: 'Tip: tap Share, then “Add to Home Screen”.',
  zh: '提示：点击分享按钮，再选择“添加到主屏幕”。',
  ja: 'ヒント：共有ボタンから「ホーム画面に追加」を選んでください。',
  es: 'Consejo: toca Compartir y luego «Añadir a pantalla de inicio».',
  fr: 'Astuce : touchez Partager puis « Sur l’écran d’accueil ».',
  de: 'Tipp: Auf „Teilen“ tippen, dann „Zum Home-Bildschirm“.',
};

const ACTION_MAP: Record<InstallLang, string> = {
  en: 'Install',
  zh: '安装',
  ja: 'インストール',
  es: 'Instalar',
  fr: 'Installer',
  de: 'Installieren',
};

const CLOSE_MAP: Record<InstallLang, string> = {
  en: 'Close',
  zh: '关闭',
  ja: '閉じる',
  es: 'Cerrar',
  fr: 'Fermer',
  de: 'Schließen',
};

const REGION_MAP: Record<InstallLang, string> = {
  en: 'App install suggestion',
  zh: '应用安装提示',
  ja: 'アプリ追加の提案',
  es: 'Sugerencia de instalación',
  fr: 'Suggestion d’installation',
  de: 'Installationsvorschlag',
};

export function getInstallNudgeCopy(langRaw: unknown, canPrompt: boolean, ios: boolean): InstallNudgeCopy {
  const lang = normalizeInstallLang(langRaw);
  return {
    message: canPrompt ? PITCH_MAP[lang] : (ios ? IOS_HINT_MAP[lang] : HINT_MAP[lang]),
    actionLabel: ACTION_MAP[lang],
    closeLabel: CLOSE_MAP[lang],
    regionLabel: REGION_MAP[lang],
  };
}

export function readDismissedAt(storage: { getItem(k: string): string | null } | null | undefined): number | null {
  try {
    const raw = storage ? storage.getItem(PWA_INSTALL_DISMISS_KEY) : null;
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function writeDismissedAt(storage: { setItem(k: string, v: string): void } | null | undefined, now: number): void {
  try { if (storage) storage.setItem(PWA_INSTALL_DISMISS_KEY, String(now)); } catch { /* ignore */ }
}

export interface PwaResultHost {
  container: HTMLElement;
  appendTarget: HTMLElement;
}

export interface PwaInstallNudgeOptions {
  win?: Window;
  doc?: Document;
  variant?: 'dark' | 'light';
  resolveHost?: (doc: Document) => PwaResultHost | null;
}

export interface PwaInstallNudgeHandle {
  refresh(): void;
  isShown(): boolean;
  hasDeferredPrompt(): boolean;
  destroy(): void;
}

interface DeferredInstallPrompt extends Event {
  prompt(): Promise<unknown> | unknown;
  userChoice?: Promise<{ outcome?: string }>;
}

const instanceMap = new WeakMap<Window, PwaInstallNudgeHandle>();

function isVisibleElement(el: Element | null, win: Window): boolean {
  if (!el) return false;
  const he = el as HTMLElement;
  if (he.hidden) return false;
  try {
    const cs = win.getComputedStyle(he);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  } catch { /* jsdom / detached */ }
  return true;
}

export function defaultNResolveHost(doc: Document, win?: Window): PwaResultHost | null {
  const w = win || (typeof window !== 'undefined' ? window : undefined);
  if (!w) return null;
  // 1) 联机 mp-client 终局弹窗（必须含 #mpAgain，排除 2.2s 轮间小结）
  const mpModals = doc.querySelectorAll('.mp-modal');
  for (let i = 0; i < mpModals.length; i += 1) {
    const m = mpModals[i] as HTMLElement;
    if (!m.classList.contains('show') && !isVisibleElement(m, w)) continue;
    if (!isVisibleElement(m, w)) continue;
    const box = m.querySelector('#mpModalBox') as HTMLElement | null;
    if (box && box.querySelector('#mpAgain')) return { container: m, appendTarget: box };
  }
  // 2) 单机/24点结算 #overlay（.show 或 pyramid 的 hidden=false）
  const overlay = doc.getElementById('overlay') as HTMLElement | null;
  if (overlay && isVisibleElement(overlay, w)) {
    const modal = overlay.querySelector('#modal') as HTMLElement | null;
    if (modal) {
      const marker = modal.querySelector('.s9-verdict, .s6-verdict, .s4-verdict, .ep-verdict, #mNext, #goAgain');
      if (marker) return { container: overlay, appendTarget: modal };
    }
  }
  return null;
}

function injectNudgeStyles(doc: Document, variant: 'dark' | 'light'): void {
  if (doc.querySelector('style[data-pwa-install-style]')) return;
  const st = doc.createElement('style');
  st.setAttribute('data-pwa-install-style', '1');
  const dark = variant === 'dark';
  const bg = dark ? 'rgba(18,19,31,.96)' : 'var(--surface,#F8FAFC)';
  const fg = dark ? '#F4F5F9' : 'var(--text,#1E1B39)';
  const muted = dark ? 'rgba(244,245,249,.78)' : 'var(--text-muted,#475569)';
  const bd = dark ? 'rgba(255,255,255,.14)' : 'var(--border,rgba(148,163,184,.35))';
  const btnBg = dark ? '#F4F5F9' : 'var(--primary,#4F46E5)';
  const btnFg = dark ? '#12131F' : '#FFFFFF';
  st.textContent = [
    '.pwa-install-nudge{position:static;display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;width:100%;max-width:100%;box-sizing:border-box;margin:14px 0 0;padding:10px 8px 10px 14px;border-radius:14px;border:1px solid ' + bd + ';background:' + bg + ';color:' + fg + ';font-size:13px;line-height:1.4;text-align:left;box-shadow:0 4px 16px rgba(15,23,42,.08);}',
    '.pwa-nudge-msg{flex:1 1 160px;min-width:0;color:' + muted + ';overflow-wrap:anywhere;word-break:break-word;}',
    '.pwa-nudge-install{flex:0 0 auto;min-height:40px;min-width:44px;padding:0 14px;border:0;border-radius:999px;background:' + btnBg + ';color:' + btnFg + ';font:inherit;font-weight:600;cursor:pointer;}',
    '.pwa-nudge-close{flex:0 0 44px;width:44px;height:44px;margin:-8px -6px -8px 0;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:999px;background:transparent;color:' + muted + ';cursor:pointer;}',
    '.pwa-nudge-close svg{width:18px;height:18px;pointer-events:none;}',
    '@media (prefers-reduced-motion: reduce){.pwa-install-nudge{transition:none!important;}}',
  ].join('\n');
  (doc.head || doc.documentElement).appendChild(st);
}

function makeCloseSvg(doc: Document): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p1 = doc.createElementNS(ns, 'path');
  p1.setAttribute('d', 'M6 6l12 12');
  const p2 = doc.createElementNS(ns, 'path');
  p2.setAttribute('d', 'M18 6L6 18');
  svg.append(p1, p2);
  return svg;
}

export function initPwaInstallNudge(opts: PwaInstallNudgeOptions = {}): PwaInstallNudgeHandle {
  const win = (opts.win ?? (typeof window !== 'undefined' ? window : undefined)) as Window | undefined;
  const doc = (opts.doc ?? win?.document ?? (typeof document !== 'undefined' ? document : undefined)) as Document | undefined;
  const noop: PwaInstallNudgeHandle = { refresh() {}, isShown: () => false, hasDeferredPrompt: () => false, destroy() {} };
  if (!win || !doc || !doc.body) return noop;
  const existing = instanceMap.get(win);
  if (existing) return existing;

  const variant = opts.variant || 'light';
  const resolveHost = opts.resolveHost || ((d: Document) => defaultNResolveHost(d, win));
  let deferred: DeferredInstallPrompt | null = null;
  let installedThisSession = false;
  let completedGames = 0;
  let banner: HTMLElement | null = null;
  let bannerHostEl: HTMLElement | null = null;
  let msgEl: HTMLElement | null = null;
  let installBtn: HTMLButtonElement | null = null;
  let promptBusy = false;
  let destroyed = false;
  let scheduled = false;
  let lastHost: PwaResultHost | null = null;

  injectNudgeStyles(doc, variant);

  const currentLang = (): string => {
    try {
      const w = win as unknown as { i18n?: { getLang?: () => string } };
      const l = w.i18n?.getLang?.() || doc.documentElement.getAttribute('lang') || 'en';
      return String(l);
    } catch { return 'en'; }
  };

  const removeBanner = (): void => {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
    bannerHostEl = null;
    msgEl = null;
    installBtn = null;
    lastHost = null;
  };

  const syncTexts = (): void => {
    if (!banner || !msgEl) return;
    const canPrompt = Boolean(deferred);
    const copy = getInstallNudgeCopy(currentLang(), canPrompt, isIosDevice(win.navigator));
    if (msgEl.textContent !== copy.message) msgEl.textContent = copy.message;
    if (banner.getAttribute('aria-label') !== copy.regionLabel) banner.setAttribute('aria-label', copy.regionLabel);
    if (installBtn && installBtn.textContent !== copy.actionLabel) installBtn.textContent = copy.actionLabel;
  };

  const runInstall = async (): Promise<void> => {
    if (!deferred || promptBusy || destroyed) return;
    promptBusy = true;
    const ev = deferred;
    deferred = null;
    try {
      await ev.prompt();
      if (ev.userChoice) await ev.userChoice;
    } catch { /* user dismissed or unavailable */ } finally {
      promptBusy = false;
      removeBanner();
      refresh();
    }
  };

  const buildBanner = (): HTMLElement => {
    const root = doc!.createElement('div');
    root.className = 'pwa-install-nudge' + (variant === 'dark' ? ' is-dark' : ' is-light');
    root.setAttribute('role', 'region');
    root.setAttribute('data-pwa-install-nudge', '1');

    const msg = doc!.createElement('span');
    msg.className = 'pwa-nudge-msg';
    root.appendChild(msg);

    if (deferred) {
      const btn = doc!.createElement('button');
      btn.type = 'button';
      btn.className = 'pwa-nudge-install';
      btn.addEventListener('click', (e) => { e.stopPropagation(); void runInstall(); });
      root.appendChild(btn);
      installBtn = btn;
    } else {
      installBtn = null;
    }

    const close = doc!.createElement('button');
    close.type = 'button';
    close.className = 'pwa-nudge-close';
    close.appendChild(makeCloseSvg(doc!));
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      writeDismissedAt(win!.localStorage, Date.now());
      removeBanner();
    });
    close.setAttribute('aria-label', getInstallNudgeCopy(currentLang(), false, false).closeLabel);
    root.appendChild(close);

    msgEl = msg;
    bannerHostEl = root;
    syncTexts();
    return root;
  };

  const refresh = (): void => {
    if (destroyed) return;
    const host = resolveHost(doc);
    if (!host) {
      if (banner) removeBanner();
      return;
    }
    const show = shouldShowInstallPrompt({
      standalone: isStandaloneMode(win),
      protectedLanding: isProtectedInviteLanding(win.location),
      completedGames,
      dismissedAt: readDismissedAt(win.localStorage),
      now: Date.now(),
      installedThisSession,
    });
    if (!show) {
      if (banner) removeBanner();
      return;
    }
    if (banner && banner.isConnected && bannerHostEl === banner && lastHost && lastHost.appendTarget === host.appendTarget) {
      // 同卡片仅同步文案/按钮状态，避免 observer 自触发
      const needBtn = Boolean(deferred);
      if (needBtn === Boolean(installBtn) && msgEl) {
        syncTexts();
        return;
      }
      removeBanner();
    }
    const el = buildBanner();
    host.appendTarget.appendChild(el);
    banner = el;
    lastHost = host;
    completedGames = Math.max(1, completedGames);
  };

  const schedule = (): void => {
    if (scheduled || destroyed) return;
    scheduled = true;
    Promise.resolve().then(() => {
      scheduled = false;
      // 真实结算由 DOM 变化自动触发：此处必须同步累计 completedGames，否则初装 0 局后仅靠 Observer 永不展示
      try { if (resolveHost(doc)) completedGames = Math.max(completedGames, 1); } catch { /* noop */ }
      refresh();
    });
  };

  const onBeforeInstall = (e: Event): void => {
    e.preventDefault();
    deferred = e as DeferredInstallPrompt;
    schedule();
  };
  const onAppInstalled = (): void => {
    installedThisSession = true;
    deferred = null;
    schedule();
  };
  const onLang = (): void => { syncTexts(); schedule(); };

  win.addEventListener('beforeinstallprompt', onBeforeInstall);
  win.addEventListener('appinstalled', onAppInstalled);
  win.addEventListener('i18n:change', onLang);
  win.addEventListener('i18n:ready', onLang);

  let observer: MutationObserver | null = null;
  try {
    const MO = (win as unknown as { MutationObserver?: typeof MutationObserver }).MutationObserver || MutationObserver;
    observer = new MO((records) => {
      const b = banner; if (b && records.length > 0 && records.every((r) => r.target && (r.target === b || b.contains(r.target)))) return;
      schedule();
    });
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  } catch { observer = null; }

  const refreshWithCompletion = (): void => {
    // 每次发现真实结算特征节点即视为完成 >=1 局；0 局未结算时 host 为 null，completedGames 不增
    const host = resolveHost(doc);
    if (host) completedGames = Math.max(completedGames, 1);
    refresh();
  };

  const handle: PwaInstallNudgeHandle = {
    refresh: refreshWithCompletion,
    isShown: () => Boolean(banner && banner.isConnected),
    hasDeferredPrompt: () => Boolean(deferred),
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      removeBanner();
      observer?.disconnect();
      win!.removeEventListener('beforeinstallprompt', onBeforeInstall);
      win!.removeEventListener('appinstalled', onAppInstalled);
      win!.removeEventListener('i18n:change', onLang);
      win!.removeEventListener('i18n:ready', onLang);
      instanceMap.delete(win!);
      try { delete (win as unknown as Record<string, unknown>).__arenaPwaNudge; } catch { /* noop */ }
    },
  };
  instanceMap.set(win, handle);
  try { (win as unknown as Record<string, unknown>).__arenaPwaNudge = handle; } catch { /* noop */ }

  // 初始只在结算节点已存在时计入完成局数
  refreshWithCompletion();
  return handle;
}
