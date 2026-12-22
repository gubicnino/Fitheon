import { View } from 'react-native';

import type { AppStateResult } from '@/server/hooks';

import { Button } from './Button';
import { Text } from './Text';

/**
 * A one-line strip under a screen's header while the latest read of the server failed and older
 * data is on screen, so coins shown after a purchase are not silently out of date. Nothing when
 * the last read succeeded.
 */
export function OfflineNote({
  result,
}: {
  result: Pick<AppStateResult, 'refreshFailed' | 'offline' | 'refreshing' | 'refetch'>;
}) {
  if (!result.refreshFailed) return null;
  const text = result.offline
    ? 'Offline. Showing what was loaded last.'
    : 'Could not refresh. This may be out of date.';
  return (
    <View
      className="mx-4 mb-2 flex-row items-center gap-3 rounded-xl bg-danger/[.12] px-3 py-2"
      accessibilityLiveRegion="polite">
      <Text className="min-w-0 flex-1 text-sm text-danger">{text}</Text>
      <Button label="Retry" variant="quiet" onPress={result.refetch} loading={result.refreshing} />
    </View>
  );
}
