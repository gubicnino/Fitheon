// POST /functions/v1/install-machine: buys a machine line for a slot (`InstallRequest`). The
// installed machine, if any, is stored in that slot. Answers `{ coinsDelta }`.
import { actionHandler, slotRef } from '../_shared/action.ts';
import { installRequestSchema } from '../_shared/validate.ts';

Deno.serve(actionHandler(installRequestSchema, body => ({ type: 'install', ...body }), { kind: 'install', ref: slotRef }));
