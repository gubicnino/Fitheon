import { getGym } from '@fitheon/catalog';
import type { Gym, GymId, Style, StyleKind } from '@fitheon/catalog';
import { levelForXp } from '@fitheon/engine';
import { applyAction } from '@fitheon/game';
import type { ActionError } from '@fitheon/game';

import type { AppState } from './appState';
import { blockedReason } from './slotSheet';

export type StyleOption = {
  styleId: string;
  name: string;
  price: number;
  /** The player can switch to it for free. */
  owned: boolean;
  /** The one the gym shows now. */
  active: boolean;
  /** Why it cannot be bought; null when it can, or when it is owned. */
  blocked: ActionError | null;
  reason: string | null;
};

/** The styles of the open gym, in catalog order. */
export type StyleSheetView = { gymId: GymId; gymName: string } & Record<StyleKind, StyleOption[]>;

function currentGym(app: AppState): Gym {
  const gym = getGym(app.game.currentGymId);
  if (!gym) throw new Error(`Unknown current gym ${app.game.currentGymId}`);
  return gym;
}

function reasonFor(app: AppState, gym: Gym, price: number, error: ActionError): string {
  return blockedReason(error, { coins: app.game.coins, price, level: levelForXp(app.game.xp), gym });
}

/** What the style sheet shows. The rules say what is owned and what can be bought. */
export function styleSheetView(app: AppState): StyleSheetView {
  const { game } = app;
  const gym = currentGym(app);
  const progress = game.gyms[gym.id];

  const option = (style: Style): StyleOption => {
    const target = { gymId: gym.id, styleId: style.id };
    const owned = applyAction(game, { type: 'set_style', ...target }).ok;
    const purchase = applyAction(game, { type: 'buy_style', ...target });
    const blocked = owned || purchase.ok ? null : purchase.error;
    return {
      styleId: style.id,
      name: style.name,
      price: style.price,
      owned,
      active: style.id === (style.kind === 'floor' ? progress?.floorStyleId : progress?.wallStyleId),
      blocked,
      reason: blocked === null ? null : reasonFor(app, gym, style.price, blocked),
    };
  };
  const ofKind = (kind: StyleKind) => gym.styles.filter(s => s.kind === kind).map(option);
  return { gymId: gym.id, gymName: gym.name, floor: ofKind('floor'), wall: ofKind('wall') };
}

/** The sentence for a style action the server refused. */
export function styleFailureReason(app: AppState, styleId: string, error: ActionError): string {
  if (error === 'already_owned') return 'You already own this style';
  if (error === 'not_owned') return 'You do not own this style yet';
  const gym = currentGym(app);
  return reasonFor(app, gym, gym.styles.find(s => s.id === styleId)?.price ?? 0, error);
}
