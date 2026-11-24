import { useId } from 'react';

/** Glass panel with an eyebrow + title, an optional icon and a badge on the right. */
export default function AccountPanel({ eyebrow, title, badge, icon, danger = false, children }) {
  const titleId = useId();
  return (
    <section className="v2-glass v2-card ac-panel" data-danger={danger || undefined} aria-labelledby={titleId}>
      <header className="ac-panel__head">
        <div className="ac-panel__titles">
          {icon}
          <div>
            <p className="ac-panel__eyebrow">{eyebrow}</p>
            <h3 id={titleId} className="ac-panel__title">{title}</h3>
          </div>
        </div>
        {badge}
      </header>
      {children}
    </section>
  );
}
