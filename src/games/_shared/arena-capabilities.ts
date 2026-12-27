/**
 * arena-capabilities.ts · T9 Fullscreen / Haptics 能力检测与受控调用（薄 DOM 适配层，委托共享 capabilities-core）
 */

import {
  CAP_HAPTICS_STORAGE_KEY,
  CAP_MOTION_STORAGE_KEY as SHARED_CAP_MOTION_STORAGE_KEY,
  detectCanFullscreen,
  detectCanVibrate,
  detectPrefersReducedMotion,
  parseHapticsEnabled,
  formatHapticsStoredValue,
  clampHapticDurationMs,
  shouldFireHaptic,
  snapshotCapabilities,
  collectCapabilityEnv,
  type CapabilitySnapshot,
} from '../../../public/shared/capabilities-core.ts';

export const HAPTICS_STORAGE_KEY = CAP_HAPTICS_STORAGE_KEY;
export const CAP_MOTION_STORAGE_KEY = SHARED_CAP_MOTION_STORAGE_KEY;

type WinLike = (Window & typeof globalThis) | Record<string, any> | null | undefined;
type DocLike = Document | Record<string, any> | null | undefined;

export function canUseArenaFullscreen(doc: DocLike): boolean {
  return detectCanFullscreen(doc);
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
    return detectCanVibrate(nav !== undefined ? nav : win?.navigator);
  } catch {
    return false;
  }
}

export function isHapticsEnabled(win: WinLike): boolean {
  try {
    return parseHapticsEnabled(win?.localStorage?.getItem(HAPTICS_STORAGE_KEY) ?? null);
  } catch {
    return true;
  }
}

export function setHapticsEnabled(win: WinLike, enabled: boolean): void {
  try { win?.localStorage?.setItem(HAPTICS_STORAGE_KEY, formatHapticsStoredValue(enabled)); } catch { /* ignore */ }
}

export function isReducedMotionForHaptics(win: WinLike, doc?: DocLike): boolean {
  try {
    const d: any = doc ?? win?.document;
    const el: any = d?.documentElement;
    const attrMotion = el && typeof el.getAttribute === 'function' ? el.getAttribute('data-motion') : null;
    const dataMotion = el?.dataset?.motion || null;
    let lsMotion: string | null = null;
    try { lsMotion = win?.localStorage?.getItem(CAP_MOTION_STORAGE_KEY) ?? null; } catch { lsMotion = null; }
    let mediaReduce = false;
    try { mediaReduce = typeof win?.matchMedia === 'function' && Boolean(win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { mediaReduce = false; }
    return detectPrefersReducedMotion({ attrMotion, dataMotion, lsMotion, mediaReduce });
  } catch {
    return false;
  }
}

export function hapticTick(win: WinLike, ms = 12, doc?: DocLike): boolean {
  try {
    if (!shouldFireHaptic({ canVibrate: canUseHaptics(win), hapticsEnabled: isHapticsEnabled(win), reducedMotion: isReducedMotionForHaptics(win, doc) })) return false;
    return Boolean(win?.navigator?.vibrate(clampHapticDurationMs(ms)));
  } catch {
    return false;
  }
}

export function getDeviceCapabilitySnapshot(win: WinLike, doc?: DocLike): CapabilitySnapshot {
  return snapshotCapabilities(collectCapabilityEnv(win, doc ?? win?.document));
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
