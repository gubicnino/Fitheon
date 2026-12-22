// POST /functions/v1/install-machine: buys a machine line for a slot, or brings the machine of a
// slot in the previous gym over as a free copy (`InstallRequest`). The installed machine, if any,
// is stored in that slot. Answers `{ coinsDelta }`. A bring-over costs nothing, so it writes no
// ledger row.
import type { InstallRequest } from '@fitheon/contract';
import type { Action } from '@fitheon/game';
import { actionHandler, slotRef } from '../_shared/action.ts';
import { installRequestSchema } from '../_shared/validate.ts';

type InstallAction = Extract<Action, { type: 'install' | 'bring_over' }>;

function toAction(body: InstallRequest): InstallAction {
  return 'fromSlotId' in body
    ? { type: 'bring_over', gymId: body.gymId, slotId: body.slotId, fromSlotId: body.fromSlotId }
    : { type: 'install', gymId: body.gymId, slotId: body.slotId, lineId: body.lineId };
}

Deno.serve(actionHandler(installRequestSchema, toAction, { kind: 'install', ref: slotRef }));
