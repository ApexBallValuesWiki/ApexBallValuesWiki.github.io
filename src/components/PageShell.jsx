import './PageShell.css';

// Sidebars removed site-wide: top navigation + dropdowns provide complete
// site traversal while maximizing horizontal viewport real estate. Ads stay
// on their explicitly configured home/calculator placements; generic shell
// slots have no approved AdSense IDs and must not bypass that allowlist.
export default function PageShell({ children }) {
  return (
    <div className="page-shell page-shell-no-sidebar">
      <main className="page-content">{children}</main>
    </div>
  );
}
