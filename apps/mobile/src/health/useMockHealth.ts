// The mock Apple Health kept in AsyncStorage (decision E5). The first read on a phone that has
// none starts it with the November week on recent dates, so onboarding has something to import.
import type { RawWorkout } from '@fitheon/engine';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { clockNow, devClockOffset } from '@/state/devClock';

import { initialMockHealth, withRecorded, workoutsSince } from './mockHealth';

export const MOCK_HEALTH_KEY = 'fitheon.mockHealth';

// Every read and write waits for the one before, so two quick taps cannot lose a workout.
let queue: Promise<unknown> = Promise.resolve();

function serial<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

async function write(workouts: RawWorkout[]): Promise<void> {
  await AsyncStorage.setItem(MOCK_HEALTH_KEY, JSON.stringify(workouts));
}

/** The stored list; a missing or unreadable one starts again as a new mock Health. */
async function read(): Promise<RawWorkout[]> {
  const raw = await AsyncStorage.getItem(MOCK_HEALTH_KEY);
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as RawWorkout[];
    } catch {
      // Falls through to a new mock Health.
    }
  }
  const initial = initialMockHealth(clockNow(devClockOffset()));
  await write(initial);
  return initial;
}

const mockHealth = {
  /** Adds a workout to the mock Health. Nothing is sent until the next sync. */
  record: (workout: RawWorkout): Promise<void> => mockHealth.recordMany([workout]),
  recordMany: (workouts: RawWorkout[]): Promise<void> =>
    serial(async () => write(withRecorded(await read(), workouts))),
  /** Empties the mock Health: a phone whose Health has no workouts. */
  clear: (): Promise<void> => serial(() => write([])),
  /** The workouts a sync at `now` sends: started within `days` days and ended by `now`. */
  fetch: (now: string, days: number): Promise<RawWorkout[]> =>
    serial(async () => workoutsSince(await read(), now, days)),
};

export type MockHealth = typeof mockHealth;

/** The mock Health's operations. They are module functions, so the object never changes. */
export function useMockHealth(): MockHealth {
  return mockHealth;
}
