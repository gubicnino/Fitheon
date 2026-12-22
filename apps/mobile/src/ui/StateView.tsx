import { ActivityIndicator, View } from 'react-native';

import type { AppStateResult } from '@/server/hooks';

import { Button } from './Button';
import { Text } from './Text';
import { colors } from './tokens';

type Props = { kind: 'loading' | 'error'; message?: string; onRetry?(): void; retrying?: boolean };

/** A whole screen's place-holder while the game loads, or when it could not be loaded. */
export function StateView({ kind, message, onRetry, retrying = false }: Props) {
  if (kind === 'loading') {
    return (
      <View className="flex-1 items-center justify-center" accessibilityLabel="Loading">
        <ActivityIndicator color={colors.muted} />
      </View>
    );
  }
  return (
    <View className="flex-1 items-center justify-center px-8" accessibilityLiveRegion="polite">
      <Text className="font-semibold text-lg">Could not load your gym</Text>
      {message !== undefined && <Text className="mt-1 text-center text-sm text-muted">{message}</Text>}
      {onRetry !== undefined && (
        <View className="mt-4">
          <Button label={retrying ? 'Retrying' : 'Retry'} onPress={onRetry} loading={retrying} />
        </View>
      )}
    </View>
  );
}

/** What a screen shows instead of its content while the game is loading or could not be loaded. */
export function AppStateFallback({
  result,
}: {
  result: Pick<AppStateResult, 'status' | 'message' | 'refreshing' | 'refetch'>;
}) {
  return result.status === 'error' ? (
    <StateView
      kind="error"
      message={result.message ?? undefined}
      onRetry={result.refetch}
      retrying={result.refreshing}
    />
  ) : (
    <StateView kind="loading" />
  );
}
