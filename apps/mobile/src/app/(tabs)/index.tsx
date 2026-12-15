import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { GymScene } from '@/gym/GymScene';
import { MoveBanner } from '@/gym/MoveBanner';
import { gymView, headerView, moveBanner, type SlotRow } from '@/state/selectors';
import { deviceTimeZone, now, useAppState, type AppStateResult } from '@/server/hooks';
import type { AppState } from '@/state/appState';
import { slotLabel } from '@/ui/labels';
import { MachineThumb } from '@/ui/MachineThumb';
import { QualityTag } from '@/ui/QualityTag';
import { Screen } from '@/ui/Screen';
import { AppStateFallback, RefreshFailedNote } from '@/ui/StateView';
import { StatusHeader } from '@/ui/StatusHeader';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

function openSlot(slotId: string): void {
  router.push({ pathname: '/slot/[slotId]', params: { slotId } });
}

function SlotListRow({ slot }: { slot: SlotRow }) {
  const filled = slot.quality !== null;
  return (
    <Pressable
      onPress={() => openSlot(slot.slotId)}
      accessibilityRole="button"
      className="flex-row items-center gap-3 border-b border-line py-3 active:opacity-70">
      <MachineThumb lineId={slot.lineId} quality={slot.quality} size={40} />
      <View className="min-w-0 flex-1">
        <Text
          className={`font-medium text-base ${filled ? 'text-fg' : 'text-coin'}`}
          numberOfLines={1}>
          {slot.machineName ?? 'Empty slot'}
        </Text>
        <Text className="text-xs text-muted">{slotLabel(slot.slotNumber)}</Text>
      </View>
      {slot.quality !== null ? (
        <QualityTag quality={slot.quality} />
      ) : (
        <Text className="font-semibold text-sm text-coin">Choose</Text>
      )}
      <ChevronRight size={16} color={colors.faint} />
    </Pressable>
  );
}

/** The current gym: header, the gym picture with slot pins, the move to the next gym, and the slot list. */
export default function GymScreen() {
  const result = useAppState();
  if (!result.app) {
    return (
      <Screen>
        <AppStateFallback result={result} />
      </Screen>
    );
  }
  return <GymContent app={result.app} result={result} />;
}

function GymContent({ app, result }: { app: AppState; result: AppStateResult }) {
  const header = useMemo(() => headerView(app, now(app), deviceTimeZone()), [app]);
  const gym = useMemo(() => gymView(app), [app]);
  const banner = useMemo(() => moveBanner(app), [app]);

  return (
    <Screen>
      <StatusHeader {...header} />
      <RefreshFailedNote result={result} />
      {/* Keyed by gym, so a gym just moved to is shown from the top. */}
      <ScrollView key={gym.gymId} className="flex-1">
        <View className="px-4 pt-2">
          <Text className="font-bold text-2xl">{gym.name}</Text>
          <Text className="text-sm text-muted">
            {gym.filled} of {gym.slots.length} slots filled · {gym.qualityCapName} quality cap
          </Text>
        </View>

        <View className="my-3 overflow-hidden">
          <GymScene gymId={gym.gymId} slots={gym.slots} onSlot={openSlot} />
        </View>

        {banner !== null && <MoveBanner key={banner.gymId} banner={banner} />}

        <View className="px-4 pb-4">
          {gym.slots.map(slot => (
            <SlotListRow key={slot.slotId} slot={slot} />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
