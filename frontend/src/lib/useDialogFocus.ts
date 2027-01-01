import { useLayoutEffect, useRef } from 'react';

const controls = 'a[href],button:enabled,select:enabled,input:enabled,textarea:enabled,[tabindex="0"]';

export function useDialogFocus(open: boolean) {
  const dialog = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!open || !panel) return;
    const previous = document.activeElement;
    const fields = () => Array.from(panel.querySelectorAll<HTMLElement>(controls))
      .filter(el => el.getClientRects().length > 0 && el.tabIndex >= 0);
    fields()[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = fields();
      const first = items[0], last = items.at(-1);
      const focused = document.activeElement;
      if (!panel.contains(focused) || focused === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    panel.addEventListener('keydown', trap);
    return () => {
      panel.removeEventListener('keydown', trap);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);
  return dialog;
}
