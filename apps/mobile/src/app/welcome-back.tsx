// Welcome Back: what the syncs since the last visit earned. Opened by OpenSync, once per batch.
import { Redirect, router } from 'expo-router';
import { useEffect } from 'react';

import { unlocksBetween } from '@/state/unlocks';
import { clearWelcomeBack, useWelcomeBack } from '@/state/welcomeBack';
import { RewardSummary } from '@/ui/RewardSummary';

export default function WelcomeBackScreen() {
  const { summary } = useWelcomeBack();
  // However the screen is closed, the summary was seen.
  useEffect(() => clearWelcomeBack, []);

  // Opened without a summary (the app was reloaded on this screen): nothing to show.
  if (summary === null) return <Redirect href="/" />;
  return (
    <RewardSummary
      summary={summary}
      unlocks={unlocksBetween(summary.levelBefore, summary.levelAfter)}
      eyebrow="Since you were last here"
      continueLabel={summary.coins > 0 ? 'Spend it' : 'See your gym'}
      listWorkouts
      onContinue={() => router.dismissTo('/')}
    />
  );
}
