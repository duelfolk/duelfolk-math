/**
 * arena-capabilities.ts · T9 Fullscreen / Haptics 能力检测与受控调用（零顶层 DOM 副作用）
 */

export const HAPTICS_STORAGE_KEY = 'arena-haptics';
export const CAP_MOTION_STORAGE_KEY = 'arena-motion';

type WinLike = (Window & typeof globalThis) | Record<string, any> | null | undefined;
type DocLike = Document | Record<string, any> | null | undefined;

export function canUseArenaFullscreen(doc: DocLike): boolean {
  try {
    if (!doc || !doc.documentElement) return false;
    const el = doc.documentElement as Element & { requestFullscreen?: unknown };
    if (!('requestFullscreen' in el) || typeof el.requestFullscreen !== 'function') return false;
    if (doc.fullscreenEnabled === false) return false;
    return true;
  } catch {
    return false;
  }
}

export function toggleArenaFullscreen(doc: DocLike): void {
  try {
    if (!doc) return;
    if (doc.fullscreenElement) {
      const exitFn = doc.exitFullscreen;
      if (typeof exitFn === 'function') {
        const p = exitFn.call(doc) as Promise<unknown> | undefined;
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      }
      return;
    }
    if (!canUseArenaFullscreen(doc)) return;
    const p = (doc.documentElement as HTMLElement).requestFullscreen() as unknown as Promise<unknown> | undefined;
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch { /* 同步 throw 不外抛 */ }
}

export function canUseHaptics(win: WinLike, nav?: Navigator | Record<string, any> | null): boolean {
  try {
    const n: any = nav !== undefined ? nav : win?.navigator;
    if (!n) return false;
    return 'vibrate' in n && typeof n.vibrate === 'function';
  } catch {
    return false;
  }
}

export function isHapticsEnabled(win: WinLike): boolean {
  try {
    return win?.localStorage?.getItem(HAPTICS_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(win: WinLike, enabled: boolean): void {
  try { win?.localStorage?.setItem(HAPTICS_STORAGE_KEY, enabled ? 'on' : 'off'); } catch { /* ignore */ }
}

export function isReducedMotionForHaptics(win: WinLike, doc?: DocLike): boolean {
  try {
    const d: any = doc ?? win?.document;
    if (d?.documentElement?.dataset?.motion === 'reduced') return true;
  } catch { /* ignore */ }
  try {
    if (win?.localStorage?.getItem(CAP_MOTION_STORAGE_KEY) === 'reduced') return true;
  } catch { /* ignore */ }
  try {
    if (typeof win?.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch { /* ignore */ }
  return false;
}

export function hapticTick(win: WinLike, ms = 12, doc?: DocLike): boolean {
  if (!canUseHaptics(win)) return false;
  if (!isHapticsEnabled(win)) return false;
  if (isReducedMotionForHaptics(win, doc)) return false;
  try {
    const dur = Math.max(10, Math.min(15, Math.round(ms)));
    return Boolean(win?.navigator?.vibrate(dur));
  } catch {
    return false;
  }
}

export type CapabilityLang = 'en' | 'zh' | 'ja' | 'es' | 'fr' | 'de';

export function normalizeCapabilityLang(raw: unknown): CapabilityLang {
  const s = String(raw || '').trim().toLowerCase().slice(0, 2);
  return s === 'zh' || s === 'ja' || s === 'es' || s === 'fr' || s === 'de' ? s : 'en';
}

export function getCapabilityStrings(langRaw: unknown): { haptics: string } {
  const lang = normalizeCapabilityLang(langRaw);
  const map: Record<CapabilityLang, string> = {
    en: 'Haptic feedback',
    zh: '触感反馈',
    ja: '触覚フィードバック',
    es: 'Vibración háptica',
    fr: 'Vibration haptique',
    de: 'Haptisches Feedback',
  };
  return { haptics: map[lang] };
}
