/**
 * Standardized Text primitive.
 * Variants: eyebrow | display | title | heading | body | muted | mono
 */
const DEFAULT_TAGS = {
  eyebrow: 'p',
  display: 'h1',
  title: 'h2',
  heading: 'h3',
  body: 'p',
  muted: 'p',
  mono: 'span',
};

export default function Text({
  variant = 'body',
  as = null,
  className = '',
  children,
  ...rest
}) {
  const Tag = as || DEFAULT_TAGS[variant] || 'p';
  const classes = [`ui-text-${variant}`, className].filter(Boolean).join(' ');
  return (
    <Tag className={classes} {...rest}>
      {children}
    </Tag>
  );
}
