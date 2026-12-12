// POST /functions/v1/swap-machine: installs a machine already stored in the slot (`SwapRequest`)
// and stores the one that was there. Free, so it has no ledger row. Answers `{ coinsDelta: 0 }`.
import { actionHandler } from '../_shared/action.ts';
import { swapRequestSchema } from '../_shared/validate.ts';

Deno.serve(actionHandler(swapRequestSchema, body => ({ type: 'swap', ...body }), null));
