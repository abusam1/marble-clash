import { settings, useSettings } from '../services/settings';
import { ADS } from './AdSlot';

/**
 * Basic consent prompt shown before any advertising script loads.
 * For EEA/UK/Swiss traffic Google requires a certified CMP (see README, "AdSense").
 */
export function ConsentBanner({ onPrivacy }: { onPrivacy: () => void }) {
  const { consent } = useSettings();
  if (!ADS.enabled || consent !== 'unset') return null;
  return (
    <div className="consent card" role="dialog" aria-label="Cookie consent">
      <p style={{ marginTop: 0 }}>
        We use local storage for your settings. With your permission, our advertising partner (Google) uses cookies to show
        personalised ads. You can change this at any time in Settings. <button className="btn ghost small" onClick={onPrivacy}>Privacy policy</button>
      </p>
      <div className="row">
        <button className="btn green small" onClick={() => settings.set({ consent: 'all' })}>Accept all</button>
        <button className="btn gray small" onClick={() => settings.set({ consent: 'necessary' })}>Necessary only</button>
      </div>
    </div>
  );
}
