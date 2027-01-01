// Keeps the onboarding open after the first import created the profile, until the player has seen
// the import summary, or the setup guide when there was nothing to import. Whether onboarding
// starts at all comes from the server (decision E6).
import type { SyncSummary } from '@fitheon/contract';
import { create } from 'zustand';

type Onboarding = {
  /** The first import is running, or its summary or the setup guide is showing. */
  active: boolean;
  /** What the first import earned, for the Import Summary screen. */
  summary: SyncSummary | null;
  /** The first import found no workouts: the setup guide is showing. */
  noWorkouts: boolean;
};

const useStore = create<Onboarding>()(() => ({ active: false, summary: null, noWorkouts: false }));

export function useOnboarding(): Onboarding {
  const active = useStore(s => s.active);
  const summary = useStore(s => s.summary);
  const noWorkouts = useStore(s => s.noWorkouts);
  return { active, summary, noWorkouts };
}

/** The first import starts: stay in onboarding even once the profile exists. */
export function beginFirstImport(): void {
  useStore.setState({ active: true, summary: null, noWorkouts: false });
}

/** The first import answered with this summary. */
export function showImportSummary(summary: SyncSummary): void {
  useStore.setState({ active: true, summary, noWorkouts: false });
}

/** The first import had nothing to send: stay for the setup guide. */
export function showSetupGuide(): void {
  useStore.setState({ active: true, summary: null, noWorkouts: true });
}

/** Leave onboarding; the screens follow the server again. */
export function finishOnboarding(): void {
  useStore.setState({ active: false, summary: null, noWorkouts: false });
}
