import { useSyncExternalStore } from 'react';
import { accountsEnabled, currentSession, loadProfile, supabase } from './supabase';
import { settings } from './settings';

export interface Account {
  /** Supabase user id when signed in; null for guests. */
  userId: string | null;
  email?: string;
  name: string;
  avatar: string;
  accessToken?: string;
}

let account: Account = { userId: null, name: settings.get().name, avatar: settings.get().avatar };
const listeners = new Set<() => void>();
const set = (a: Account) => {
  account = a;
  listeners.forEach((l) => l());
};

export const accountStore = {
  get: () => account,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** Re-reads the guest name/avatar from settings or the profile from Supabase. */
  async refresh() {
    const s = await currentSession();
    if (s) {
      const p = await loadProfile(s.user.id);
      set({ userId: s.user.id, email: s.user.email, name: p?.username ?? 'Player', avatar: p?.avatar_url ?? 'marble:0', accessToken: s.access_token });
    } else set({ userId: null, name: settings.get().name, avatar: settings.get().avatar });
  },
};

if (accountsEnabled) {
  void accountStore.refresh();
  supabase!.auth.onAuthStateChange(() => void accountStore.refresh());
}
settings.subscribe(() => {
  if (!account.userId) set({ ...account, name: settings.get().name, avatar: settings.get().avatar });
});

export const useAccount = () => useSyncExternalStore(accountStore.subscribe, accountStore.get);
