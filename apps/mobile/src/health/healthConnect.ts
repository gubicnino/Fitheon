// Maps Health Connect exercise sessions to the engine's workouts and back. Pure, so it is tested
// without a phone; `phoneHealth.android.ts` does the reading.
import type { RawWorkout } from '@fitheon/engine';

/** The fields of a Health Connect exercise session that are used here. */
export interface ExerciseSession {
  startTime: string;
  endTime: string;
  exerciseType: number;
  title?: string | null;
  metadata?: { id?: string; dataOrigin?: string; recordingMethod?: number };
}

/** Health Connect's RECORDING_METHOD_MANUAL_ENTRY: typed in by hand, which earns nothing. */
export const MANUAL_ENTRY = 3;

const OTHER = 'Other';
const OTHER_WORKOUT = 0;
/** The server refuses a longer title. */
const TITLE_MAX = 200;

/**
 * Health Connect's exercise types under the HealthKit names the engine's type bases use. The
 * numbers are the library's `ExerciseType`; a type that is not listed becomes 'Other'. Where two
 * share a name, the first is the one written back.
 */
const ACTIVITY_TYPES: readonly (readonly [number, string])[] = [
  [70, 'TraditionalStrengthTraining'],
  [81, 'TraditionalStrengthTraining'],
  [13, 'FunctionalStrengthTraining'],
  [36, 'HighIntensityIntervalTraining'],
  [56, 'Running'],
  [57, 'Running'],
  [53, 'Rowing'],
  [54, 'Rowing'],
  [74, 'Swimming'],
  [73, 'Swimming'],
  [79, 'Walking'],
  [83, 'Yoga'],
  [48, 'Pilates'],
  [71, 'Flexibility'],
  [33, 'MindAndBody'],
  [8, 'Cycling'],
  [9, 'Cycling'],
  [2, 'Badminton'],
  [4, 'Baseball'],
  [5, 'Basketball'],
  [10, 'BootCamp'],
  [11, 'Boxing'],
  [14, 'Cricket'],
  [16, 'Dance'],
  [25, 'Elliptical'],
  [26, 'ExerciseClass'],
  [27, 'Fencing'],
  [28, 'AmericanFootball'],
  [29, 'AustralianFootball'],
  [31, 'DiscSports'],
  [32, 'Golf'],
  [34, 'Gymnastics'],
  [35, 'Handball'],
  [37, 'Hiking'],
  [38, 'Hockey'],
  [39, 'SkatingSports'],
  [60, 'SkatingSports'],
  [41, 'JumpRope'],
  [44, 'MartialArts'],
  [46, 'PaddleSports'],
  [50, 'Racquetball'],
  [51, 'Climbing'],
  [55, 'Rugby'],
  [58, 'Sailing'],
  [59, 'UnderwaterDiving'],
  [61, 'Skiing'],
  [62, 'Snowboarding'],
  [63, 'Snowshoeing'],
  [64, 'Soccer'],
  [65, 'Softball'],
  [66, 'Squash'],
  [68, 'StairClimbing'],
  [69, 'StairClimbing'],
  [72, 'SurfingSports'],
  [75, 'TableTennis'],
  [76, 'Tennis'],
  [78, 'Volleyball'],
  [80, 'WaterPolo'],
];

export function activityTypeOf(exerciseType: number): string {
  return ACTIVITY_TYPES.find(([type]) => type === exerciseType)?.[1] ?? OTHER;
}

export function exerciseTypeOf(activityType: string): number {
  return ACTIVITY_TYPES.find(([, name]) => name === activityType)?.[0] ?? OTHER_WORKOUT;
}

/**
 * A session as the engine takes it, or null when it has no id to recognise it by. Health Connect
 * keeps no METs and no time without pauses, so METs are null (the type base applies) and the
 * duration is the whole span.
 */
export function workoutFromSession(session: ExerciseSession): RawWorkout | null {
  const id = session.metadata?.id;
  const startMs = Date.parse(session.startTime);
  const endMs = Date.parse(session.endTime);
  if (!id || Number.isNaN(startMs) || Number.isNaN(endMs)) return null;
  return {
    hkUuid: id,
    activityType: activityTypeOf(session.exerciseType),
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    durationS: (endMs - startMs) / 1000,
    mets: null,
    sourceBundle: session.metadata?.dataOrigin || null,
    title: session.title?.slice(0, TITLE_MAX) || null,
    userEntered: session.metadata?.recordingMethod === MANUAL_ENTRY,
  };
}
