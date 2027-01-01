import { router, useFocusEffect, type Href } from 'expo-router';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Paintbrush from 'lucide-react-native/icons/paintbrush';
import { useCallback, useMemo, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { GymScene } from '@/gym/GymScene';
import { MoveBanner } from '@/gym/MoveBanner';
import { gymView, headerView, moveBanner, type SlotRow } from '@/state/selectors';
import { useAccount } from '@/server/account';
import { deviceTimeZone, now, useAppState, type AppStateResult } from '@/server/hooks';
import type { AppState } from '@/state/appState';
import { hideLoginPrompt, shouldPromptLogin, useLoginPromptHidden } from '@/state/loginPrompt';
import { useOnboarding } from '@/state/onboarding';
import { slotLabel } from '@/ui/labels';
import { MachineThumb } from '@/ui/MachineThumb';
import { QualityTag } from '@/ui/QualityTag';
import { Screen } from '@/ui/Screen';
import { OfflineNote } from '@/ui/OfflineNote';
import { AppStateFallback } from '@/ui/StateView';
import { StatusHeader } from '@/ui/StatusHeader';
import { Text } from '@/ui/Text';
import { LoginPrompt } from '@/ui/LoginPrompt';
import { colors } from '@/ui/tokens';

/**
 * Opens a sheet. Held from the first tap until this screen is focused again (the sheet was
 * closed), so a double tap on a row or a pin, or two fingers on two of them, opens one sheet.
 */
function useOpenSheet(): (sheet: Href) => void {
  const opening = useRef(false);
  useFocusEffect(
    useCallback(() => {
      opening.current = false;
    }, []),
  );
  return useCallback((sheet: Href) => {
    if (opening.current) return;
    opening.current = true;
    router.push(sheet);
  }, []);
}

function SlotListRow({ slot, onOpen }: { slot: SlotRow; onOpen(slotId: string): void }) {
  const filled = slot.quality !== null;
  return (
    <Pressable
      onPress={() => onOpen(slot.slotId)}
      accessibilityRole="button"
      accessibilityLabel={`${slotLabel(slot.slotNumber)}: ${slot.machineName ?? 'empty'}`}
      accessibilityHint="Opens this slot"
      className="flex-row items-center gap-3 border-b border-line py-3 active:opacity-70">
      <MachineThumb lineId={slot.lineId} quality={slot.quality} size={48} />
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
  const openSheet = useOpenSheet();
  const openSlot = (slotId: string) => openSheet({ pathname: '/slot/[slotId]', params: { slotId } });
  const account = useAccount();
  const prompt = useLoginPromptHidden();
  const onboarding = useOnboarding();
  // Waits until the session and the stored "Not now" date have both been read.
  const showPrompt =
    account.ready &&
    prompt.loaded &&
    shouldPromptLogin({
      isAnonymous: account.isAnonymous,
      startedAt: app.startedAt,
      now: now(app),
      hiddenUntil: prompt.hiddenUntil,
      summaryOpen: onboarding.active,
    });

  return (
    <Screen>
      <StatusHeader {...header} />
      <OfflineNote result={result} />
      {/* Keyed by gym, so a gym just moved to is shown from the top. */}
      <ScrollView key={gym.gymId} className="flex-1">
        <View className="flex-row items-end justify-between gap-3 px-4 pt-2">
          <View className="min-w-0 flex-1">
            <Text className="font-bold text-2xl">{gym.name}</Text>
            <Text className="text-sm text-muted">
              {gym.filled} of {gym.slots.length} slots filled · {gym.qualityCapName} quality cap
            </Text>
          </View>
          <Pressable
            onPress={() => openSheet('/style')}
            accessibilityRole="button"
            accessibilityLabel="Style"
            accessibilityHint="Opens the floor and wall styles"
            hitSlop={6}
            className="flex-row items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 active:opacity-70">
            <Paintbrush size={15} color={colors.fg} />
            <Text className="font-medium text-sm">Style</Text>
          </Pressable>
        </View>

        <View className="my-3 overflow-hidden">
          <GymScene view={gym} onSlot={openSlot} />
        </View>

        {banner !== null && <MoveBanner key={banner.gymId} banner={banner} />}

        <View className="px-4 pb-4">
          {gym.slots.map(slot => (
            <SlotListRow key={slot.slotId} slot={slot} onOpen={openSlot} />
          ))}
        </View>
      </ScrollView>
      {showPrompt && <LoginPrompt onSave={() => router.push('/account')} onLater={() => hideLoginPrompt(now(app))} />}
    </Screen>
  );
}
