// Android: workouts come from Health Connect. Expo Go does not contain the library's native
// module, so there the mock stays.
import type { RawWorkout } from '@fitheon/engine';
import { TurboModuleRegistry } from 'react-native';
import type { Permission } from 'react-native-health-connect';

import { exerciseTypeOf, workoutFromSession } from './healthConnect';
import { workoutsSince } from './mockHealth';
import { HealthAccessError, type PhoneHealth } from './phoneHealth.types';
import { mockHealth } from './useMockHealth';

const READ: Permission = { accessType: 'read', recordType: 'ExerciseSession' };
const WRITE: Permission = { accessType: 'write', recordType: 'ExerciseSession' };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Returning from the permission screen reaches the app within this time of its answer. */
const AFTER_ASKING_MS = 2000;

const UNAVAILABLE = 'Health Connect is missing or needs an update. Install it from the Play Store, then try again.';
const DENIED = 'Fitheon has no access to your workouts. In Health Connect, open App permissions → Fitheon and allow Exercise.';
const AHEAD = 'Health Connect takes no workouts dated ahead. Tap Back to today, then record again.';

// Importing the library without its native module throws, so it is loaded only when needed.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const library = () => require('react-native-health-connect') as typeof import('react-native-health-connect');

let asking = false;
let askedAt = Number.NEGATIVE_INFINITY;

async function connect() {
  const hc = library();
  const status = await hc.getSdkStatus();
  if (status !== hc.SdkAvailabilityStatus.SDK_AVAILABLE || !(await hc.initialize())) {
    throw new HealthAccessError(UNAVAILABLE);
  }
  return hc;
}

type Granted = readonly { accessType: string; recordType: string }[];
const has = (granted: Granted, wanted: Permission) =>
  granted.some(p => p.accessType === wanted.accessType && p.recordType === wanted.recordType);

async function requireAccess(hc: Awaited<ReturnType<typeof connect>>, wanted: Permission[], ask: boolean) {
  const allowed = (granted: Granted) => wanted.every(p => has(granted, p));
  if (allowed(await hc.getGrantedPermissions())) return;
  if (!ask) throw new HealthAccessError(DENIED);
  asking = true;
  try {
    await hc.requestPermission(wanted);
  } finally {
    asking = false;
    askedAt = Date.now();
  }
  if (!allowed(await hc.getGrantedPermissions())) throw new HealthAccessError(DENIED);
}

const healthConnect: PhoneHealth = {
  mock: false,

  async fetch(now, days, options) {
    const hc = await connect();
    await requireAccess(hc, [READ], options?.askAccess === true);
    const startTime = new Date(Date.parse(now) - days * DAY_MS).toISOString();
    const workouts: RawWorkout[] = [];
    let pageToken: string | undefined;
    do {
      const page = await hc.readRecords('ExerciseSession', {
        timeRangeFilter: { operator: 'after', startTime },
        ...(pageToken ? { pageToken } : {}),
      });
      for (const session of page.records) {
        const workout = workoutFromSession(session);
        if (workout !== null) workouts.push(workout);
      }
      pageToken = page.pageToken;
    } while (pageToken);
    return workoutsSince(workouts, now, days);
  },

  async recordMany(workouts) {
    // "Next day" moves only the game's clock; Health Connect goes by the phone's.
    if (workouts.some(w => Date.parse(w.endAt) > Date.now())) throw new HealthAccessError(AHEAD);
    const hc = await connect();
    await requireAccess(hc, [READ, WRITE], true);
    // The same workout recorded again replaces the earlier one: the highest version wins.
    const clientRecordVersion = Date.now();
    await hc.insertRecords(
      workouts.map(w => ({
        recordType: 'ExerciseSession' as const,
        startTime: w.startAt,
        endTime: w.endAt,
        exerciseType: exerciseTypeOf(w.activityType),
        ...(w.title === null ? {} : { title: w.title }),
        metadata: {
          clientRecordId: w.hkUuid,
          clientRecordVersion,
          recordingMethod: hc.RecordingMethod.RECORDING_METHOD_ACTIVELY_RECORDED,
          device: { type: hc.DeviceType.TYPE_PHONE },
        },
      })),
    );
  },

  async clear() {
    const hc = await connect();
    // Without the permission nothing was ever saved here.
    if (!has(await hc.getGrantedPermissions(), WRITE)) return;
    // Health Connect deletes only records this app wrote.
    await hc.deleteRecordsByTimeRange('ExerciseSession', {
      operator: 'after',
      startTime: new Date(0).toISOString(),
    });
  },

  askingAccess: () => asking || Date.now() - askedAt < AFTER_ASKING_MS,
};

export const phoneHealth: PhoneHealth = TurboModuleRegistry.get('HealthConnect') === null ? mockHealth : healthConnect;
