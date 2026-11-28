import { useEffect } from 'react';

/**
 * Roving-tabindex fallback for horizontal `role="toolbar"` containers when native
 * `focusgroup="toolbar wrap"` is unsupported. Keeps enabled matching items reachable
 * via ArrowLeft / ArrowRight / Home / End on one Tab stop.
 */
export function useRovingToolbar(barRef, itemSelector) {
  useEffect(() => {
    const bar = barRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return undefined;

    const getItems = () => [...bar.querySelectorAll(itemSelector)].filter((el) => !el.disabled);

    const syncTabs = (activeEl) => {
      const items = getItems();
      const target = items.includes(activeEl) ? activeEl : items[0];
      items.forEach((el) => {
        el.tabIndex = el === target ? 0 : -1;
      });
    };

    syncTabs(document.activeElement);

    const observer = new MutationObserver(() => syncTabs(document.activeElement));
    observer.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });

    function onFocusIn(e) {
      const items = getItems();
      if (items.includes(e.target)) syncTabs(e.target);
    }

    function onKeyDown(e) {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
      const items = getItems();
      const current = items.indexOf(e.target);
      if (current < 0) return;

      e.preventDefault();
      const rtl = getComputedStyle(bar).direction === 'rtl';
      let next = current;
      if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = items.length - 1;
      else if (e.key === 'ArrowRight') next = (current + (rtl ? -1 : 1) + items.length) % items.length;
      else next = (current + (rtl ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      observer.disconnect();
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [barRef, itemSelector]);
}
