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

/**
 * A line above a screen's content when the latest read of the server failed, so coins shown after a
 * purchase are not silently out of date. Nothing when the last read succeeded.
 */
export function RefreshFailedNote({
  result,
}: {
  result: Pick<AppStateResult, 'refreshFailed' | 'refreshing' | 'refetch'>;
}) {
  if (!result.refreshFailed) return null;
  return (
    <View
      className="mx-4 mb-2 flex-row items-center gap-3 rounded-xl bg-danger/[.12] px-3 py-2"
      accessibilityLiveRegion="polite">
      <Text className="min-w-0 flex-1 text-sm text-danger">Could not refresh. This may be out of date.</Text>
      <Button label="Retry" variant="quiet" onPress={result.refetch} loading={result.refreshing} />
    </View>
  );
}
