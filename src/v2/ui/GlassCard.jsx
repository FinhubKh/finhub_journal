export default function GlassCard({ title, actions, as: Tag = 'section', className = '', children, ...rest }) {
  return (
    <Tag className={`v2-glass v2-card ${className}`} {...rest}>
      {title || actions ? (
        <header className="v2-card__head">
          {title ? <h2 className="v2-card__title">{title}</h2> : <span />}
          {actions ? <div className="v2-card__actions">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </Tag>
  );
}
