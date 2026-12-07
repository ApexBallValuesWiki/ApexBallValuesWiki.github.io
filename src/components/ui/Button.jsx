import { Link } from 'react-router-dom';

/**
 * Standardized Button primitive.
 * Supports: primary | secondary | ghost | danger | accent, sizes sm | md | lg, pill shape.
 */
export default function Button({
  variant = 'secondary',
  size = 'md',
  pill = false,
  to = null,
  href = null,
  type = 'button',
  className = '',
  children,
  ...rest
}) {
  const classes = [
    'ui-btn',
    `ui-btn-${variant}`,
    `ui-btn-${size}`,
    pill ? 'ui-btn-pill' : '',
    className,
  ].filter(Boolean).join(' ');

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {children}
      </Link>
    );
  }
  if (href) {
    return (
      <a href={href} className={classes} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}
