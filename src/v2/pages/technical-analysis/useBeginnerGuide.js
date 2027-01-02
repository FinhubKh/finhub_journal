import { useCallback, useEffect, useState } from 'react';
import {
  createGuideState,
  guideKeyAction,
  guideSteps,
  isGuideSeen,
  markGuideSeen,
  reduceGuide,
} from '../../../lib/technicalAnalysis/beginnerGuide';

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Open/step state for one Technical beginner tour (`atr` or `sessions`). */
export function useBeginnerGuide(pageId, { ready = true } = {}) {
  const steps = guideSteps(pageId);
  const [state, setState] = useState(() => createGuideState({
    seen: isGuideSeen(pageId, browserStorage()),
    total: steps.length,
  }));

  const dispatch = useCallback((type) => {
    setState((cur) => {
      return reduceGuide(cur, { type });
    });
  }, []);

  useEffect(() => {
    if (state.seen) markGuideSeen(pageId, browserStorage());
  }, [state.seen, pageId]);

  const next = useCallback(() => dispatch('next'), [dispatch]);
  const back = useCallback(() => dispatch('back'), [dispatch]);
  const skip = useCallback(() => dispatch('skip'), [dispatch]);
  const reopen = useCallback(() => dispatch('reopen'), [dispatch]);
  const open = Boolean(state.open && ready);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const action = guideKeyAction(e.key, e.target);
      if (!action) return;
      e.preventDefault();
      dispatch(action);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dispatch]);

  const step = steps[state.index] || steps[0];
  return {
    steps,
    step,
    index: state.index,
    total: steps.length,
    open,
    isFirst: state.index === 0,
    isLast: state.index === steps.length - 1,
    direction: state.direction,
    animKey: state.animKey,
    next,
    back,
    skip,
    reopen,
  };
}
