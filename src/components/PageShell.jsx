import AdSlot from './AdSlot';
import './PageShell.css';

// Sidebars removed site-wide: top navigation + dropdowns provide complete
// site traversal while maximizing horizontal viewport real estate.
export default function PageShell({ showAds = true, children }) {
  return (
    <div className="page-shell page-shell-no-sidebar">
      <main className="page-content">
        {showAds && <AdSlot placement="banner" className="apex-ad-shell-banner" />}
        {children}
        {showAds && <AdSlot placement="banner300x250" className="apex-ad-shell-mid" />}
        {showAds && <AdSlot placement="native" className="apex-ad-shell-native" />}
      </main>
    </div>
  );
}
