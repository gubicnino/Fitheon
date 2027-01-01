// The developer clock offset, kept on this device only. The server honours it only when the
// project has FITHEON_DEV_CLOCK=1 (decision D2); otherwise it uses its own time.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export const DEV_CLOCK_KEY = 'fitheon.devClock';

type DevClock = { offsetMs: number; advance(ms: number): void; reset(): void };

function store(offsetMs: number): void {
  AsyncStorage.setItem(DEV_CLOCK_KEY, String(offsetMs)).catch((error: unknown) => {
    console.warn('Fitheon: saving the developer clock failed', error);
  });
}

const useStore = create<DevClock>()((set, get) => ({
  offsetMs: 0,
  advance(ms) {
    const offsetMs = get().offsetMs + ms;
    set({ offsetMs });
    store(offsetMs);
  },
  reset() {
    set({ offsetMs: 0 });
    store(0);
  },
}));

// Read once at start-up; an unreadable or missing value means no offset.
AsyncStorage.getItem(DEV_CLOCK_KEY)
  .then(raw => {
    const offsetMs = Number(raw);
    if (raw !== null && Number.isFinite(offsetMs)) useStore.setState({ offsetMs });
  })
  .catch((error: unknown) => console.warn('Fitheon: reading the developer clock failed', error));

export function useDevClock(): DevClock {
  const offsetMs = useStore(s => s.offsetMs);
  const advance = useStore(s => s.advance);
  const reset = useStore(s => s.reset);
  return { offsetMs, advance, reset };
}

/** The offset right now, for code outside a render (a server call started by a tap). */
export function devClockOffset(): number {
  return useStore.getState().offsetMs;
}

/** Back to the real time, for code outside a render (after an account is deleted). */
export function resetDevClock(): void {
  useStore.getState().reset();
}

/** The current time as the game sees it with this offset. */
export function clockNow(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}
