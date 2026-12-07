/**
 * Standardized UI Surface Container primitive.
 * Variants: card | elevated | inset | matte | glass
 */
export default function Container({
  as: Tag = 'div',
  variant = 'card',
  padding = 'md',
  className = '',
  children,
  ...rest
}) {
  const classes = [
    'ui-surface',
    variant === 'card' ? 'card' : `ui-surface-${variant}`,
    padding && padding !== 'none' ? `ui-surface-pad-${padding}` : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <Tag className={classes} {...rest}>
      {children}
    </Tag>
  );
}
