import { View } from 'react-native';

import type { ActivityRow } from '@/state/selectors';

import { CoinIcon } from './CoinIcon';
import { formatNumber, multiplierLabel } from './labels';
import { Text } from './Text';

const TABULAR = { fontVariant: ['tabular-nums' as const] };

/** One processed workout: what it earned, or greyed with the reason it did not count. */
export function WorkoutRow({ w }: { w: ActivityRow }) {
  const counted = w.status === 'counted';
  return (
    <View className={`flex-row items-center gap-3 border-b border-line py-3 ${counted ? '' : 'opacity-50'}`}>
      <View className="min-w-0 flex-1">
        <Text className="font-medium text-base" numberOfLines={1}>
          {w.title ?? w.activityLabel}
        </Text>
        <Text className="mt-0.5 text-xs text-muted" numberOfLines={1}>
          {w.title ? `${w.activityLabel} · ` : ''}
          {w.minutes} min · {w.source}
        </Text>
      </View>
      {counted ? (
        <View className="items-end">
          <View className="flex-row items-center gap-1.5">
            <CoinIcon size={14} />
            <Text className="font-medium text-sm" style={TABULAR}>
              {w.coins > 0 ? '+' : ''}
              {formatNumber(w.coins)}
            </Text>
          </View>
          <View className="mt-0.5 flex-row gap-2">
            {w.multiplier !== null && (
              <Text className="text-xs text-muted" style={TABULAR}>
                {multiplierLabel(w.multiplier)}
              </Text>
            )}
            {w.xp > 0 && (
              <Text className="text-xs text-xp" style={TABULAR}>
                +{w.xp} XP
              </Text>
            )}
          </View>
        </View>
      ) : (
        <Text className="font-medium text-xs text-muted">{w.reason}</Text>
      )}
    </View>
  );
}
