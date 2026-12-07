import Dropdown from '../Dropdown';

/**
 * Standardized Dropdown Menu primitive wrapping Dropdown with theme-library variants.
 * Variants: default | compact | pill | elevated
 */
export default function DropdownMenu({
  variant = 'default',
  className = '',
  ...props
}) {
  const variantClass = variant && variant !== 'default' && variant !== 'compact'
    ? `ui-dropdown-${variant}`
    : '';
  return (
    <Dropdown
      compact={variant === 'compact'}
      className={[variantClass, className].filter(Boolean).join(' ')}
      {...props}
    />
  );
}
