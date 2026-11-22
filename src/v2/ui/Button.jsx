/** variant: 'primary' | 'ghost' | 'danger'; size: 'md' (36px) | 'lg' (44px) */
export function Button({ variant = 'ghost', size = 'md', type = 'button', className = '', ...rest }) {
  const sizeClass = size === 'lg' ? ' v2-btn--lg' : '';
  return <button type={type} className={`v2-btn v2-btn--${variant}${sizeClass} ${className}`} {...rest} />;
}
