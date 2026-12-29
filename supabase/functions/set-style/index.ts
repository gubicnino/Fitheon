// POST /functions/v1/set-style: switches a gym to a floor or wall style the player owns
// (`StyleRequest`). Free, so it has no ledger row. Answers `{ coinsDelta: 0 }`.
import { actionHandler } from '../_shared/action.ts';
import { styleRequestSchema } from '../_shared/validate.ts';

Deno.serve(actionHandler(styleRequestSchema, body => ({ type: 'set_style', ...body }), null));
