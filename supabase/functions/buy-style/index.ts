// POST /functions/v1/buy-style: buys a floor or wall style of an unlocked gym and applies it
// (`StyleRequest`). Answers `{ coinsDelta }`.
import { actionHandler } from '../_shared/action.ts';
import { styleRequestSchema } from '../_shared/validate.ts';

Deno.serve(actionHandler(
  styleRequestSchema,
  body => ({ type: 'buy_style', ...body }),
  { kind: 'style', ref: action => action.styleId },
));
