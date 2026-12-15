// POST /functions/v1/set-current-gym: opens a gym the player has unlocked (`SetCurrentGymRequest`).
// Free, so it has no ledger row. Answers `{ coinsDelta: 0 }`.
import { actionHandler } from '../_shared/action.ts';
import { setCurrentGymRequestSchema } from '../_shared/validate.ts';

Deno.serve(actionHandler(setCurrentGymRequestSchema, body => ({ type: 'set_current_gym', ...body }), null));
