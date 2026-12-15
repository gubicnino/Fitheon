import { ArrowRight } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { errorMessage } from '@/server/api';
import { useGameAction } from '@/server/hooks';
import type { MoveBanner as Banner } from '@/state/selectors';
import { CoinIcon } from '@/ui/CoinIcon';
import { formatNumber } from '@/ui/labels';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

/** The offer to move to the next gym. Without the coins it says how many are missing. */
export function MoveBanner({ banner }: { banner: Banner }) {
  const { name, canMove } = banner;
  const cost = formatNumber(banner.cost);
  const action = useGameAction();
  const [error, setError] = useState<string | null>(null);
  // Held from the question until the answer or the end of the call, so two quick taps cannot ask
  // twice: the second confirmation would pay for the gym after this one.
  const asking = useRef(false);

  // On success the game has been read again, so the screen already shows the new gym.
  const move = async () => {
    setError(null);
    const result = await action.run({ type: 'move_gym' });
    asking.current = false;
    if (!result.ok) setError(errorMessage(result.error));
  };

  const confirm = () => {
    if (asking.current) return;
    asking.current = true;
    Alert.alert(`Move to ${name} for ${cost} coins?`, 'Your current gym stays as it is.', [
      { text: 'Cancel', style: 'cancel', onPress: () => (asking.current = false) },
      { text: 'Move', onPress: () => void move() },
    ]);
  };

  const detail = canMove
    ? `Level ${banner.levelGate} reached · ${banner.slotCount} slots, ${banner.qualityCapName} quality`
    : `Need ${formatNumber(banner.missingCoins)} more coins`;
  const disabled = !canMove || action.pending;

  return (
    <View className="px-4 pb-3">
      <Pressable
        onPress={confirm}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Move to ${name} for ${cost} coins. ${detail}`}
        accessibilityState={{ disabled, busy: action.pending }}
        className={`flex-row items-center gap-3 rounded-2xl p-3 pl-4 ${canMove ? 'bg-coin active:opacity-80' : 'border border-line bg-surface'}`}>
        <View className="min-w-0 flex-1">
          <Text className={`font-bold text-base ${canMove ? 'text-coin-ink' : 'text-fg'}`}>Move to {name}</Text>
          <Text className={`text-sm ${canMove ? 'text-coin-ink opacity-80' : 'text-muted'}`}>{detail}</Text>
        </View>
        <View
          className={`shrink-0 flex-row items-center gap-1 rounded-full px-3 py-1.5 ${canMove ? 'bg-coin-ink' : 'bg-raised'}`}>
          {action.pending ? (
            <ActivityIndicator size="small" color={colors.coin} />
          ) : (
            <>
              <CoinIcon size={14} />
              <Text className={`font-semibold text-sm tabular-nums ${canMove ? 'text-coin' : 'text-muted'}`}>{cost}</Text>
              {canMove && <ArrowRight size={14} color={colors.coin} />}
            </>
          )}
        </View>
      </Pressable>
      {error !== null && (
        <View className="mt-2 rounded-xl bg-danger/[.12] px-3 py-2" accessibilityLiveRegion="polite">
          <Text className="text-sm text-danger">{error}</Text>
        </View>
      )}
    </View>
  );
}
