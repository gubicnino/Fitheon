import { useState } from 'react';
import { Alert } from 'react-native';

import { errorMessage } from '@/server/api';
import { useGameAction } from '@/server/hooks';
import { formatNumber } from '@/ui/labels';

// Held from the question until the answer or the end of the call, so two quick taps cannot ask
// twice: the second confirmation would pay for the gym after this one. Shared by every screen
// that offers the move.
let asking = false;

export type Move = { confirm(): void; pending: boolean; error: string | null };

/** Moving to the next gym: asks first, then calls the server. `onMoved` runs after a success. */
export function useMoveGym(next: { name: string; cost: number }, onMoved?: () => void): Move {
  const action = useGameAction();
  const [error, setError] = useState<string | null>(null);

  // On success the game has been read again, so the screens already show the new gym.
  const move = async () => {
    setError(null);
    try {
      const result = await action.run({ type: 'move_gym' });
      if (result.ok) onMoved?.();
      else setError(errorMessage(result.error));
    } catch (e) {
      console.warn('Fitheon: moving gym failed', e);
      setError(errorMessage('internal'));
    } finally {
      asking = false;
    }
  };

  const confirm = () => {
    if (asking) return;
    asking = true;
    Alert.alert(`Move to ${next.name} for ${formatNumber(next.cost)} coins?`, 'Your current gym stays as it is.', [
      { text: 'Cancel', style: 'cancel', onPress: () => (asking = false) },
      { text: 'Move', onPress: () => void move() },
    ]);
  };

  return { confirm, pending: action.pending, error };
}
