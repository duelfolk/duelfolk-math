type I18nWin = { window?: { i18n?: { t?: (k: string, v?: Record<string, string | number>) => string } } };

/** 取 mg 键文案（与 _shared/i18n-t.ts 同一 fallback 链：window.i18n.t → key）。 */
function tRaw(key: string): string {
  try {
    const win = (globalThis as unknown as I18nWin).window;
    const fn = win?.i18n?.t;
    if (win?.i18n && typeof fn === 'function') return String(fn.call(win.i18n, key));
  } catch { /* 字典尚未注入 */ }
  return key;
}

/** 剥离词典 mg.shared_eraser 自带的 ⌫ 前缀，避免与线性 SVG 退格图标重复。 */
export function cleanEraserLabel(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/⌫/gu, '').replace(/\s+/g, ' ').trim();
}

/** 取干净的退格文案；字典未就绪（仍返回裸 key）时回退已有文本，避免闪 key。 */
export function sudokuEraseLabel(fallback = 'Erase'): string {
  const cleaned = cleanEraserLabel(tRaw('mg.shared_eraser'));
  if (cleaned && !/^(mg|ml)\./.test(cleaned)) return cleaned;
  return fallback;
}

/** 幂等同步三盘退格按钮文字（SVG 所在按钮不带 data-i18n，不会被 i18n textContent 覆盖）。 */
export function syncSudokuToolLabels(root?: ParentNode): void {
  const scope = root || (typeof document !== 'undefined' ? document : null);
  if (!scope) return;
  scope.querySelectorAll<HTMLElement>('.pk.erase .erase-lbl').forEach((el) => {
    const next = sudokuEraseLabel(el.textContent || 'Erase');
    if (next && el.textContent !== next) el.textContent = next;
    const btn = el.closest('button');
    if (btn && next && btn.getAttribute('aria-label') !== next) btn.setAttribute('aria-label', next);
  });
}
