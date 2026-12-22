// Keeps the onboarding open after the first import created the profile, until the player has seen
// the import summary. Whether onboarding starts at all comes from the server (decision E6).
import type { SyncSummary } from '@fitheon/contract';
import { create } from 'zustand';

type Onboarding = {
  /** The first import is running or its summary is showing. */
  active: boolean;
  /** What the first import earned, for the Import Summary screen. */
  summary: SyncSummary | null;
};

const useStore = create<Onboarding>()(() => ({ active: false, summary: null }));

export function useOnboarding(): Onboarding {
  const active = useStore(s => s.active);
  const summary = useStore(s => s.summary);
  return { active, summary };
}

/** The first import starts: stay in onboarding even once the profile exists. */
export function beginFirstImport(): void {
  useStore.setState({ active: true, summary: null });
}

/** The first import answered with this summary. */
export function showImportSummary(summary: SyncSummary): void {
  useStore.setState({ active: true, summary });
}

/** Leave onboarding; the screens follow the server again. */
export function finishOnboarding(): void {
  useStore.setState({ active: false, summary: null });
}
