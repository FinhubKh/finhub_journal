/**
 * Open v2 modals, oldest first. Only the top one reacts to Escape and traps Tab, so a dialog
 * opened over another (a confirm over the trade detail, a preview over its screenshots)
 * closes on its own.
 */
export function createModalStack() {
  const items = [];
  return {
    push(token) {
      items.push(token);
    },
    remove(token) {
      const i = items.lastIndexOf(token);
      if (i !== -1) items.splice(i, 1);
    },
    isTop(token) {
      return items.length > 0 && items[items.length - 1] === token;
    },
    size() {
      return items.length;
    },
  };
}

/** The one stack every v2 Modal shares. */
export const modalStack = createModalStack();
