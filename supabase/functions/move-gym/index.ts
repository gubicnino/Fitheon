// POST /functions/v1/move-gym: opens the next gym for its price (`MoveGymRequest`, an empty body)
// and makes it the current one. Answers `{ coinsDelta }`.
import { actionHandler } from '../_shared/action.ts';
import { moveGymRequestSchema } from '../_shared/validate.ts';

// Moving opens the new gym, so the gym the player ends up in is the one that was paid for.
Deno.serve(actionHandler(
  moveGymRequestSchema,
  () => ({ type: 'move_gym' }),
  { kind: 'move_gym', ref: (_action, state) => state.currentGymId },
));
