/**
 * Wraps an async `fn(key)` so that while a call for a key is pending, every further call for that
 * key gets the same promise instead of starting another. Once it settles (either way) the next call runs `fn` again.
 */
export function singleFlight(fn) {
  const pending = new Map();
  return (key) => {
    const running = pending.get(key) ?? fn(key).finally(() => pending.delete(key));
    pending.set(key, running);
    return running;
  };
}
