import { router } from 'expo-router';
import Building2 from 'lucide-react-native/icons/building-2';
import Check from 'lucide-react-native/icons/check';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Lock from 'lucide-react-native/icons/lock';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import type { GymId, Quality } from '@fitheon/catalog';
import { useMoveGym, type Move } from '@/gym/useMoveGym';
import { errorMessage } from '@/server/api';
import { deviceTimeZone, now, useAppState, useGameAction, type AppStateResult } from '@/server/hooks';
import type { AppState } from '@/state/appState';
import { gymsView, headerView, type GymCard } from '@/state/selectors';
import { CoinIcon } from '@/ui/CoinIcon';
import { formatNumber } from '@/ui/labels';
import { Screen } from '@/ui/Screen';
import { OfflineNote } from '@/ui/OfflineNote';
import { AppStateFallback } from '@/ui/StateView';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

// Full class names, so Tailwind finds them when it scans the source.
const CAP_CLASS: Record<Quality, string> = { 1: 'text-q1', 2: 'text-q2', 3: 'text-q3', 4: 'text-q4' };

function openGymTab(): void {
  router.navigate('/');
}

function ErrorNote({ message }: { message: string }) {
  return (
    <View className="mt-2 rounded-xl bg-danger/[.12] px-3 py-2" accessibilityLiveRegion="polite">
      <Text className="text-sm text-danger">{message}</Text>
    </View>
  );
}

/** A gym's square on the left of its row. Pictures come with the gym art. */
function GymTile({ locked }: { locked: boolean }) {
  const Icon = locked ? Lock : Building2;
  return (
    <View className="h-16 w-16 items-center justify-center rounded-xl bg-surface">
      <Icon size={locked ? 16 : 26} color={colors.muted} />
    </View>
  );
}

type OwnedProps = { card: GymCard; busy: boolean; pressed: boolean; error: string | null; onOpen(): void };

/** A gym the player has: a tap opens it on the Gym tab. */
function OwnedGym({ card, busy, pressed, error, onOpen }: OwnedProps) {
  const here = card.state === 'current';
  const detail = `${here ? "You're here · " : ''}${card.slotsFilled} of ${card.slotsTotal} slots filled`;
  const cap = `${card.qualityCapName} quality cap`;
  return (
    <View>
      <Pressable
        onPress={onOpen}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`${card.name}. ${detail}. ${cap}`}
        accessibilityHint="Opens this gym"
        accessibilityState={{ disabled: busy, busy: pressed, selected: here }}
        className="flex-row items-center gap-3 rounded-2xl py-2 active:opacity-70">
        <GymTile locked={false} />
        <View className="min-w-0 flex-1">
          <Text className="font-semibold text-base">{card.name}</Text>
          <Text className="text-sm text-muted">{detail}</Text>
          <Text className="text-sm text-muted">{cap}</Text>
        </View>
        {pressed ? (
          <ActivityIndicator size="small" color={colors.muted} />
        ) : (
          <ChevronRight size={18} color={colors.faint} />
        )}
      </Pressable>
      {error !== null && <ErrorNote message={error} />}
    </View>
  );
}

function Requirement({ met, label, detail }: { met: boolean; label: string; detail: string }) {
  return (
    <View
      className="flex-row items-center gap-3"
      accessible
      accessibilityLabel={`${label}: ${met ? 'met' : 'not met'}. ${detail}`}>
      <View className={`h-6 w-6 items-center justify-center rounded-full ${met ? 'bg-go' : 'bg-raised'}`}>
        {met ? (
          <Check size={14} strokeWidth={3} color={colors.ink} />
        ) : (
          <Lock size={12} color={colors.faint} />
        )}
      </View>
      <Text className="flex-1 font-medium text-base">{label}</Text>
      <Text className={`text-sm tabular-nums ${met ? 'text-muted' : 'text-fg'}`}>{detail}</Text>
    </View>
  );
}

type NextProps = { card: GymCard; level: number; coins: number; busy: boolean; move: Move };

/** The gym to move to, with what it asks for. */
function NextGym({ card, level, coins, busy, move }: NextProps) {
  const { confirm, pending, error } = move;
  const cost = formatNumber(card.moveCost);
  const missing = formatNumber(card.moveCost - coins);
  const ready = card.levelMet && card.coinsMet;
  const disabled = !ready || busy;

  return (
    <View className="rounded-3xl border border-line bg-surface p-5">
      <Text className="font-medium text-sm text-muted">Next gym</Text>
      <Text className="mt-0.5 font-bold text-2xl">{card.name}</Text>
      <Text className="mt-1 text-sm text-muted">
        {card.slotsTotal} slots · machines up to{' '}
        <Text className={`font-semibold text-sm ${CAP_CLASS[card.qualityCap]}`}>{card.qualityCapName}</Text>
      </Text>

      <View className="mt-4 gap-2.5">
        <Requirement
          met={card.levelMet}
          label={`Level ${card.levelGate}`}
          detail={card.levelMet ? 'Reached' : `You're level ${level}`}
        />
        <Requirement
          met={card.coinsMet}
          label={`${cost} coins`}
          detail={card.coinsMet ? `You have ${formatNumber(coins)}` : `${missing} to go`}
        />
      </View>

      <Pressable
        onPress={confirm}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={ready ? `Move to ${card.name} for ${cost} coins` : undefined}
        accessibilityState={{ disabled, busy: pending }}
        className={`mt-5 min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3 ${ready ? 'bg-coin active:opacity-80' : 'bg-raised'}`}>
        {pending ? (
          <ActivityIndicator size="small" color={colors['coin-ink']} />
        ) : ready ? (
          <>
            <Text className="font-semibold text-base text-coin-ink">Move in ·</Text>
            <CoinIcon size={16} />
            <Text className="font-semibold text-base text-coin-ink tabular-nums">{cost}</Text>
          </>
        ) : (
          <Text className="font-semibold text-base text-muted">
            {card.levelMet ? `Need ${missing} more coins` : `Unlocks at level ${card.levelGate}`}
          </Text>
        )}
      </Pressable>
      {error !== null && <ErrorNote message={error} />}
    </View>
  );
}

function LockedGym({ card }: { card: GymCard }) {
  const detail = `Level ${card.levelGate} · ${formatNumber(card.moveCost)} coins · ${card.slotsTotal} slots`;
  return (
    <View className="flex-row items-center gap-3 py-2" accessible accessibilityLabel={`${card.name}, locked. ${detail}`}>
      <GymTile locked />
      <View className="min-w-0 flex-1">
        <Text className="font-semibold text-base">{card.name}</Text>
        <Text className="text-sm text-muted">{detail}</Text>
      </View>
    </View>
  );
}

/** The chain of gyms: the ones the player has, the next one with its requirements, and the rest. */
export default function GymsScreen() {
  const result = useAppState();
  if (!result.app) {
    return (
      <Screen>
        <AppStateFallback result={result} />
      </Screen>
    );
  }
  return <GymsContent app={result.app} result={result} />;
}

function GymsContent({ app, result }: { app: AppState; result: AppStateResult }) {
  const cards = useMemo(() => gymsView(app), [app]);
  const { coins, level } = useMemo(() => headerView(app, now(app), deviceTimeZone()), [app]);
  const next = cards.find(card => card.state === 'next');
  const move = useMoveGym({ name: next?.name ?? '', cost: next?.moveCost ?? 0 }, openGymTab);
  const action = useGameAction();
  const busy = action.pending || move.pending;
  const [opening, setOpening] = useState<GymId | null>(null);
  const [failed, setFailed] = useState<{ gymId: GymId; message: string } | null>(null);
  // Set at once, unlike `pending`, so a second tap in the same frame does not open another gym.
  const switching = useRef(false);

  const open = async (card: GymCard) => {
    if (switching.current) return;
    setFailed(null);
    if (card.state === 'current') {
      openGymTab();
      return;
    }
    switching.current = true;
    setOpening(card.gymId);
    try {
      const answer = await action.run({ type: 'set_current_gym', gymId: card.gymId });
      if (answer.ok) openGymTab();
      else setFailed({ gymId: card.gymId, message: errorMessage(answer.error) });
    } catch (e) {
      console.warn('Fitheon: switching gym failed', e);
      setFailed({ gymId: card.gymId, message: errorMessage('internal') });
    } finally {
      switching.current = false;
      setOpening(null);
    }
  };

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-2">
        <Text className="font-bold text-3xl" accessibilityRole="header">
          Gyms
        </Text>
        <View
          className="flex-row items-center gap-1.5 rounded-full border border-line bg-surface py-1.5 pl-2 pr-3"
          accessible
          accessibilityLabel={`${formatNumber(coins)} coins`}>
          <CoinIcon size={18} />
          <Text className="font-bold text-base tabular-nums">{formatNumber(coins)}</Text>
        </View>
      </View>
      <OfflineNote result={result} />
      <ScrollView className="flex-1" contentContainerClassName="px-4 pb-6">
        {cards.map((card, index) => (
          <View key={card.gymId}>
            {index > 0 && <View className="ml-8 h-6 w-px bg-line" />}
            {card.state === 'next' ? (
              <NextGym card={card} level={level} coins={coins} busy={busy} move={move} />
            ) : card.state === 'locked' ? (
              <LockedGym card={card} />
            ) : (
              <OwnedGym
                card={card}
                busy={busy}
                pressed={opening === card.gymId}
                error={failed?.gymId === card.gymId ? failed.message : null}
                onOpen={() => void open(card)}
              />
            )}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
