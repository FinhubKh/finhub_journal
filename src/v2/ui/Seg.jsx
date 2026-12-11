import { useLayoutEffect, useRef, useState } from 'react';

/** Segmented control. options: [{ id, label, lang? }]. `label` names the group for screen readers; `lang` marks an option written in another language. */
export default function Seg({ options, value, onChange, label }) {
  const rootRef = useRef(null);
  const [thumb, setThumb] = useState(null);
  // Labels too: "My plans (9)" → "(10)" changes the active option's width.
  const optionsKey = options.map((o) => `${o.id}:${o.label}`).join('|');

  useLayoutEffect(() => {
    function measure() {
      const el = rootRef.current?.querySelector('[aria-pressed="true"]');
      const next = el ? { x: el.offsetLeft, w: el.offsetWidth } : null;
      setThumb((prev) => (prev && next && prev.x === next.x && prev.w === next.w ? prev : next));
    }
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [value, optionsKey]);

  return (
    <div ref={rootRef} className="v2-seg" role="group" aria-label={label}>
      {thumb ? (
        <span className="v2-seg__thumb" style={{ '--x': `${thumb.x}px`, '--w': `${thumb.w}px` }} aria-hidden="true" />
      ) : null}
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          lang={o.lang}
          className="v2-seg__opt"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
