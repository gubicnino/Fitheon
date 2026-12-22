// Import Summary: what the first import earned. "See your garage" ends the onboarding.
import { router } from 'expo-router';
import { useEffect } from 'react';

import { finishOnboarding, useOnboarding } from '@/state/onboarding';
import { unlocksBetween } from '@/state/unlocks';
import { RewardSummary } from '@/ui/RewardSummary';

export default function ImportSummaryScreen() {
  const { summary } = useOnboarding();

  // Opened without an import (the app was reloaded on this screen): nothing to show. A player with
  // a profile goes to the gym; one without goes back to Welcome (a protected route ignores it).
  useEffect(() => {
    if (summary !== null) return;
    finishOnboarding();
    router.replace('/onboarding');
  }, [summary]);

  if (summary === null) return null;
  return (
    <RewardSummary
      summary={summary}
      unlocks={unlocksBetween(summary.levelBefore, summary.levelAfter)}
      eyebrow="Your last 7 days"
      title="You've already earned a head start."
      continueLabel="See your garage"
      onContinue={finishOnboarding}
    />
  );
}
