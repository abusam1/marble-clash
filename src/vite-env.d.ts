/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SERVER_URL?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_PUBLIC_URL?: string;
  readonly ADSENSE_ENABLED?: string;
  readonly ADSENSE_CLIENT_ID?: string;
  readonly ADSENSE_HOME_SLOT?: string;
  readonly ADSENSE_MENU_SLOT?: string;
  readonly ADSENSE_RESULTS_SLOT?: string;
  readonly ADSENSE_FOOTER_SLOT?: string;
}
