import { useEffect, useState } from 'react';
import { INVESTOR_GUIDE_STEPS, guideKeyStep } from '../lib/investorGuide';
import { stepMove } from '../lib/stepProgress';

/**
 * Step state of the investor guide. `animKey` changes on every move (it re-keys the slide so the
 * enter animation replays); `direction` is 1 forward, -1 back. With `keyboard`, the arrow keys
 * and Enter move between steps (the full-page guide).
 */
export function useInvestorGuide({ keyboard = false } = {}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [animKey, setAnimKey] = useState(0);
  const total = INVESTOR_GUIDE_STEPS.length;

  function goTo(next) {
    const move = stepMove(index, next, total);
    if (!move) return;
    setDirection(move.direction);
    setIndex(move.index);
    setAnimKey((k) => k + 1);
  }

  function startOver() {
    setDirection(1);
    setIndex(0);
    setAnimKey((k) => k + 1);
  }

  useEffect(() => {
    if (!keyboard) return undefined;
    function onKey(e) {
      const delta = guideKeyStep(e.key);
      if (delta) goTo(index + delta);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [keyboard, index]);

  return {
    steps: INVESTOR_GUIDE_STEPS,
    step: INVESTOR_GUIDE_STEPS[index],
    index,
    total,
    isFirst: index === 0,
    isLast: index === total - 1,
    direction,
    animKey,
    goTo,
    startOver,
  };
}
