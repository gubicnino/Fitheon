import ArrowRight from 'lucide-react-native/icons/arrow-right';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { MoveBanner as Banner } from '@/state/selectors';
import { CoinIcon } from '@/ui/CoinIcon';
import { formatNumber } from '@/ui/labels';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

import { useMoveGym } from './useMoveGym';

/** The offer to move to the next gym. Without the coins it says how many are missing. */
export function MoveBanner({ banner }: { banner: Banner }) {
  const { name, canMove } = banner;
  const cost = formatNumber(banner.cost);
  const { confirm, pending, error } = useMoveGym(banner);

  const detail = canMove
    ? `Level ${banner.levelGate} reached · ${banner.slotCount} slots, ${banner.qualityCapName} quality`
    : `Need ${formatNumber(banner.missingCoins)} more coins`;
  const disabled = !canMove || pending;

  return (
    <View className="px-4 pb-3">
      <Pressable
        onPress={confirm}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Move to ${name} for ${cost} coins. ${detail}`}
        accessibilityState={{ disabled, busy: pending }}
        className={`flex-row items-center gap-3 rounded-2xl p-3 pl-4 ${canMove ? 'bg-coin active:opacity-80' : 'border border-line bg-surface'}`}>
        <View className="min-w-0 flex-1">
          <Text className={`font-bold text-base ${canMove ? 'text-coin-ink' : 'text-fg'}`}>Move to {name}</Text>
          <Text className={`text-sm ${canMove ? 'text-coin-ink opacity-80' : 'text-muted'}`}>{detail}</Text>
        </View>
        <View
          className={`shrink-0 flex-row items-center gap-1 rounded-full px-3 py-1.5 ${canMove ? 'bg-coin-ink' : 'bg-raised'}`}>
          {pending ? (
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
