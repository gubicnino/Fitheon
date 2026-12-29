import { View } from 'react-native';

import type { GymSummary } from '@/state/login';

import { Button } from './Button';
import { Text } from './Text';

export type GymCard = {
  /** "On this phone" or "In your account". */
  title: string;
  summary: GymSummary;
  /** The read stopped at its limit, so there may be more workouts than counted. */
  workoutsCapped: boolean;
  action: string;
  onChoose: () => void;
};

const number = (n: number) => n.toLocaleString('en-GB');

function lastWorkout(iso: string | null): string {
  if (iso === null) return 'No workouts yet';
  const date = new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `Last workout: ${date}`;
}

function Card({ card, disabled, loading }: { card: GymCard; disabled: boolean; loading: boolean }) {
  const { summary } = card;
  const machines = `${number(summary.machines)} ${summary.machines === 1 ? 'machine' : 'machines'}`;
  const count = `${number(summary.workouts)}${card.workoutsCapped ? '+' : ''}`;
  const workouts = `${count} ${summary.workouts === 1 && !card.workoutsCapped ? 'workout' : 'workouts'}`;
  const lines = [
    summary.gymName,
    `Level ${summary.level} · ${number(summary.coins)} coins`,
    `${machines} · ${workouts}`,
    lastWorkout(summary.lastWorkoutAt),
  ];
  return (
    <View className="min-w-0 flex-1 rounded-2xl border border-line bg-surface p-3">
      <View accessible accessibilityLabel={`${card.title}: ${lines.join(', ')}`}>
        <Text className="font-semibold text-xs uppercase tracking-wide text-faint">{card.title}</Text>
        <Text className="mt-2 font-semibold text-base">{lines[0]}</Text>
        <Text className="mt-1 text-sm text-muted" style={{ fontVariant: ['tabular-nums'] }}>
          {lines[1]}
        </Text>
        <Text className="text-sm text-muted" style={{ fontVariant: ['tabular-nums'] }}>
          {lines[2]}
        </Text>
        <Text className="mt-1 text-xs text-faint">{lines[3]}</Text>
      </View>
      <View className="mt-3 min-h-[44px] justify-center">
        <Button label={card.action} onPress={card.onChoose} disabled={disabled} loading={loading} />
      </View>
    </View>
  );
}

type Props = {
  phone: GymCard;
  account: GymCard;
  /** A choice is being carried out: both buttons are disabled, the chosen one spins. */
  pending: 'phone' | 'account' | null;
};

/** The two gyms side by side when a login finds a gym on both the phone and the account. */
export function GymChoice({ phone, account, pending }: Props) {
  return (
    <View className="flex-row gap-3">
      <Card card={phone} disabled={pending !== null} loading={pending === 'phone'} />
      <Card card={account} disabled={pending !== null} loading={pending === 'account'} />
    </View>
  );
}
