// POST /functions/v1/upgrade-machine: raises the machine installed in a slot one quality tier
// (`UpgradeRequest`). Answers `{ coinsDelta }`.
import { actionHandler, slotRef } from '../_shared/action.ts';
import { upgradeRequestSchema } from '../_shared/validate.ts';

Deno.serve(actionHandler(upgradeRequestSchema, body => ({ type: 'upgrade', ...body }), { kind: 'upgrade', ref: slotRef }));
