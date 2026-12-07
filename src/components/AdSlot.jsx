import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  areAdsAllowed,
  buildAdsterraBannerSrcDoc,
  resolvePlacement,
} from '../utils/ads';
import { PRIVACY_CHANGE_EVENT } from '../utils/privacyChoices';
import './AdSlot.css';

const MOBILE_MEDIA = '(max-width: 767px)';
const EMPTY_AD_COLLAPSE_MS = 4000;

function hasRenderedCreative(root) {
  if (!root) return false;
  for (const node of root.childNodes || []) {
    if (node.nodeType === 3 && node.textContent?.trim()) return true;
    if (node.nodeType === 1) {
      const tag = node.tagName?.toUpperCase();
      if (tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'LINK' && tag !== 'NOSCRIPT') {
        return true;
      }
    }
  }
  return false;
}

export default function AdSlot({ placement = 'banner', ready = true, className = '' }) {
  const [allowed, setAllowed] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(MOBILE_MEDIA).matches
      : false
  ));
  const nativeContainerRef = useRef(null);
  const bannerFrameRef = useRef(null);
  const bannerCleanupRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(MOBILE_MEDIA);
    const onMatch = (e) => setIsMobile(Boolean(e.matches));
    setIsMobile(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onMatch);
      return () => mq.removeEventListener('change', onMatch);
    }
    mq.addListener?.(onMatch);
    return () => mq.removeListener?.(onMatch);
  }, []);

  const spec = useMemo(() => resolvePlacement(placement, isMobile), [placement, isMobile]);

  useEffect(() => {
    const update = () => {
      setAllowed(Boolean(areAdsAllowed() && ready && spec));
    };
    window.addEventListener('apex-ads-state', update);
    window.addEventListener(PRIVACY_CHANGE_EVENT, update);
    update();
    return () => {
      window.removeEventListener('apex-ads-state', update);
      window.removeEventListener(PRIVACY_CHANGE_EVENT, update);
    };
  }, [ready, spec]);

  useEffect(() => {
    setUnavailable(false);
  }, [allowed, spec?.id, spec?.key]);

  const watchForFill = useCallback((root, onEmpty) => {
    if (!root || hasRenderedCreative(root)) return () => {};
    let done = false;
    let observer = null;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      observer?.disconnect();
    };
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(() => {
        if (hasRenderedCreative(root)) finish();
      });
      observer.observe(root, { childList: true, subtree: true, characterData: true });
    }
    const timer = window.setTimeout(() => {
      if (done) return;
      const filled = hasRenderedCreative(root);
      finish();
      if (!filled) onEmpty();
    }, EMPTY_AD_COLLAPSE_MS);
    return finish;
  }, []);

  useEffect(() => {
    if (!allowed || !spec || spec.format !== 'native' || unavailable) return undefined;
    const host = nativeContainerRef.current;
    if (!host) return undefined;

    // Ensure only one script instance runs per container mount
    const existingScript = document.querySelector(`script[data-apex-adsterra-key="${spec.key}"]`);
    if (existingScript) existingScript.remove();
    host.innerHTML = '';

    let active = true;
    let stopWatch = () => {};

    const script = document.createElement('script');
    script.async = true;
    if (spec.fetchPriority) script.setAttribute('fetchpriority', spec.fetchPriority);
    script.setAttribute('data-cfasync', 'false');
    script.setAttribute('data-apex-adsterra', 'true');
    script.setAttribute('data-apex-adsterra-key', spec.key);
    script.onload = () => {
      if (!active) return;
      stopWatch = watchForFill(host, () => {
        if (active) setUnavailable(true);
      });
    };
    script.onerror = () => {
      if (active) setUnavailable(true);
    };
    script.src = spec.invokeUrl;
    host.parentNode?.insertBefore(script, host);

    return () => {
      active = false;
      stopWatch();
      script.remove();
      host.innerHTML = '';
    };
  }, [allowed, spec, unavailable, watchForFill]);

  useEffect(() => () => {
    bannerCleanupRef.current?.();
    bannerCleanupRef.current = null;
  }, [allowed, spec?.id, spec?.key]);

  const handleBannerLoad = useCallback(() => {
    bannerCleanupRef.current?.();
    bannerCleanupRef.current = null;
    try {
      const frame = bannerFrameRef.current;
      if (frame?.contentWindow?.__apexAdError) {
        setUnavailable(true);
        return;
      }
      const body = frame?.contentDocument?.body;
      if (!body) return;
      bannerCleanupRef.current = watchForFill(body, () => setUnavailable(true));
    } catch {
      /* Cross-origin frame errors leave the container visible as fallback. */
    }
  }, [watchForFill]);

  const bannerSrcDoc = useMemo(() => (
    allowed && spec?.format === 'iframe' ? buildAdsterraBannerSrcDoc(spec) : ''
  ), [allowed, spec]);

  if (!allowed || !spec || unavailable) return null;

  return (
    <aside
      className={['apex-ad-slot-wrapper', `apex-ad-${spec.format}`, className].filter(Boolean).join(' ')}
      aria-label="Advertisement"
      data-adsterra-placement={spec.id}
      data-adsterra-key={spec.key}
    >
      <span className="apex-ad-label">Advertisement</span>
      {spec.format === 'native' ? (
        <div
          id={spec.containerId}
          ref={nativeContainerRef}
          className="apex-ad-native-box"
          data-apex-adsterra-container="true"
        />
      ) : (
        <div
          className="apex-ad-banner-frame"
          style={{ width: spec.width, height: spec.height }}
        >
          <iframe
            ref={bannerFrameRef}
            title={`Advertisement (${spec.width}x${spec.height})`}
            srcDoc={bannerSrcDoc}
            width={spec.width}
            height={spec.height}
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation"
            referrerPolicy="strict-origin-when-cross-origin"
            scrolling="no"
            frameBorder="0"
            onLoad={handleBannerLoad}
          />
        </div>
      )}
    </aside>
  );
}
