import { useEffect, useRef } from 'react';
import { useSettings } from '../services/settings';

const env = import.meta.env;
export const ADS = {
  enabled: env.ADSENSE_ENABLED === 'true' && /^ca-pub-\d{10,20}$/.test(env.ADSENSE_CLIENT_ID ?? ''),
  client: env.ADSENSE_CLIENT_ID ?? '',
  slots: {
    home: env.ADSENSE_HOME_SLOT ?? '',
    menu: env.ADSENSE_MENU_SLOT ?? '',
    results: env.ADSENSE_RESULTS_SLOT ?? '',
    footer: env.ADSENSE_FOOTER_SLOT ?? '',
  },
};

type Placement = keyof typeof ADS.slots;
declare global {
  interface Window {
    adsbygoogle?: unknown[] & { requestNonPersonalizedAds?: number };
  }
}

let scriptLoaded = false;
function loadScript(nonPersonalized: boolean) {
  window.adsbygoogle = window.adsbygoogle || [];
  // honour the visitor's choice: "necessary only" still allows non-personalised ads
  window.adsbygoogle.requestNonPersonalizedAds = nonPersonalized ? 1 : 0;
  if (scriptLoaded) return;
  scriptLoaded = true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADS.client)}`;
  document.head.appendChild(s);
}

/**
 * Reusable, policy-safe ad placement. Renders nothing at all (no empty gap) unless AdSense
 * is enabled, the slot id is configured and the visitor answered the consent banner.
 * Never place it over the board or next to game controls.
 */
export function AdSlot({ placement }: { placement: Placement }) {
  const { consent } = useSettings();
  const slot = ADS.slots[placement];
  const ref = useRef<HTMLModElement>(null);
  const active = ADS.enabled && !!slot && consent !== 'unset';

  useEffect(() => {
    if (!active || !ref.current || ref.current.dataset.adsbygoogleStatus) return;
    loadScript(consent !== 'all');
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      /* ad blockers: ignore */
    }
  }, [active, consent]);

  if (!active) return null;
  return (
    <aside className="ad" aria-label="Advertisement">
      <small>Advertisement</small>
      <ins
        ref={ref}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={ADS.client}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
