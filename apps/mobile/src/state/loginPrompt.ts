// The popup that suggests saving the gym to an email: when it shows, and how long "Not now" hides it.
// The hidden-until date is kept on this phone only.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export const PROMPT_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
export const PROMPT_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;
export const LOGIN_PROMPT_KEY = 'fitheon.loginPromptHiddenUntil';

export type PromptInput = {
  isAnonymous: boolean;
  /** `profiles.created_at`. */
  startedAt: string;
  /** The app's clock, with the developer offset, so "Next day" can bring the popup. */
  now: string;
  hiddenUntil: string | null;
  summaryOpen: boolean;
};

/** Only for an anonymous player, from 3 days after the start, and not while "Not now" holds. */
export function shouldPromptLogin(input: PromptInput): boolean {
  if (!input.isAnonymous || input.summaryOpen) return false;
  const now = Date.parse(input.now);
  const started = Date.parse(input.startedAt);
  if (!Number.isFinite(now) || !Number.isFinite(started)) return false;
  if (now - started < PROMPT_AFTER_MS) return false;
  if (input.hiddenUntil === null) return true;
  const hiddenUntil = Date.parse(input.hiddenUntil);
  // An unreadable date hides it: better a week late than shown at the wrong time.
  if (!Number.isFinite(hiddenUntil)) return false;
  return now >= hiddenUntil;
}

type Store = { hiddenUntil: string | null; loaded: boolean };

const useStore = create<Store>()(() => ({ hiddenUntil: null, loaded: false }));

// Read once at start-up; the popup waits until this has answered.
AsyncStorage.getItem(LOGIN_PROMPT_KEY)
  .then(raw => useStore.setState({ hiddenUntil: raw, loaded: true }))
  .catch((error: unknown) => {
    console.warn('Fitheon: reading the login popup date failed', error);
    useStore.setState({ loaded: true });
  });

function store(hiddenUntil: string | null): void {
  useStore.setState({ hiddenUntil });
  const saved = hiddenUntil === null ? AsyncStorage.removeItem(LOGIN_PROMPT_KEY) : AsyncStorage.setItem(LOGIN_PROMPT_KEY, hiddenUntil);
  saved.catch((error: unknown) => console.warn('Fitheon: saving the login popup date failed', error));
}

export function useLoginPromptHidden(): Store {
  const hiddenUntil = useStore(s => s.hiddenUntil);
  const loaded = useStore(s => s.loaded);
  return { hiddenUntil, loaded };
}

/** "Not now": hidden for PROMPT_AGAIN_MS from `now` (the app's clock). */
export function hideLoginPrompt(now: string): void {
  store(new Date(Date.parse(now) + PROMPT_AGAIN_MS).toISOString());
}

/** Forgets "Not now", for a log-out: the next player starts with a clean slate. */
export function resetLoginPrompt(): void {
  store(null);
}
