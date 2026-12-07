# AdsTerra Advertising Configuration

Advertising is powered by **AdsTerra** with host-aware placements configured in `src/utils/ads.js` and rendered via `src/components/AdSlot.jsx`.

## Production (`apexballvalueswiki.github.io`)

| Placement | Format | Key / Container | Where Rendered |
|---|---|---|---|
| **Native Banner** | Async container (`container-e0c885251e9929836e281ac4ae518b0c`) | `e0c885251e9929836e281ac4ae518b0c` | Bottom of the shared page shell on eligible WIKI/Values pages; explicit slots on Landing and Minigames |
| **Desktop Leaderboard** | `728×90` sandboxed iframe | `1dc2e19c430f34e5e1d924aeb166ae89` | Responsive top-of-shell banner (`>= 768px`) on eligible WIKI/Values pages; explicit slots on Landing and Minigames |
| **Mobile Banner** | `320×50` sandboxed iframe | `7b13c295ef63ac5deb4e243191de0df6` | Responsive top-of-shell banner (`< 768px`) on eligible WIKI/Values pages; explicit slots on Landing and Minigames |

## Test Realm (`zenithvalues.github.io`)

| Placement | Format | Key / Container | Script Source |
|---|---|---|---|
| **Native Banner** | Async container (`container-e0c885251e9929836e281ac4ae518b0c`, `fetchpriority="high"`, `data-cfasync="false"`) | `e0c885251e9929836e281ac4ae518b0c` | `https://bauval.org/21/e0c885251e9929836e281ac4ae518b0c` |
| **Desktop Leaderboard** | `728×90` sandboxed iframe (`data-cfasync="false"`) | `1dc2e19c430f34e5e1d924aeb166ae89` | `https://bauval.org/22/1dc2e19c430f34e5e1d924aeb166ae89` |
| **Mobile Banner** | `320×50` sandboxed iframe (`data-cfasync="false"`) | `7b13c295ef63ac5deb4e243191de0df6` | `https://bauval.org/22/7b13c295ef63ac5deb4e243191de0df6` |

## Safety & Gating Rules

1. **Host gate:** Only `apexballvalueswiki.github.io` and `zenithvalues.github.io` (`isAdsAllowedHost()`) serve ads, using each realm's dedicated placement keys. Local previews and unknown hosts fail closed.
2. **Always-on default:** Ads render automatically on allowed public content routes when maintenance is clear (`VITE_ADS_ENABLED` defaults to enabled unless explicitly set to `'false'`). The Privacy choices panel controls local statistics only; it does not disable ads.
3. **Excluded routes:** `/privacy`, `/terms`, `/cookies`, `/cookie-policy`, `/disclaimer`, `/legal`, `/about`, `/contact`, `/credits`, `/changelog`, `/achievements`, `/bug-report`, `/invite`, `/admin` (including subroutes), `/theme-editor`, and `/themes`. Ad routing uses the explicit content-route list plus `/wiki/*` and `/values/*` families; unknown routes outside those families fail closed.
4. **Emergency kill switch:** Set `VITE_ADS_ENABLED=false` in the build environment if the operator needs ads taken down.
5. **Optional host overrides:** Set `VITE_ADSTERRA_NATIVE_URL` / `VITE_ADSTERRA_BANNER_BASE` (production) or `VITE_ADSTERRA_TEST_NATIVE_URL` / `VITE_ADSTERRA_TEST_BANNER_BASE` (test realm) if custom invoke hosts change.
