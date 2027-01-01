import { useMemo } from 'react';
import { SectionList, View } from 'react-native';

import { HEALTH_NAME } from '@/health/healthName';
import { activityDays, type ActivityDay, type ActivityRow } from '@/state/selectors';
import { useAppState, type AppStateResult } from '@/server/hooks';
import type { AppState } from '@/state/appState';
import { EmptyState } from '@/ui/EmptyState';
import { dayLabel } from '@/ui/labels';
import { Screen } from '@/ui/Screen';
import { OfflineNote } from '@/ui/OfflineNote';
import { AppStateFallback } from '@/ui/StateView';
import { Text } from '@/ui/Text';
import { WorkoutRow } from '@/ui/WorkoutRow';

type Section = { key: string; title: string; data: ActivityRow[] };

function toSections(days: ActivityDay[]): Section[] {
  return days.map(day => ({
    key: day.localDate ?? 'unreadable',
    title: day.localDate ? dayLabel(day.localDate) : 'Unknown date',
    data: day.workouts,
  }));
}

/** Every processed workout, grouped by day, newest first. Uncounted ones say why. */
export default function ActivityScreen() {
  const result = useAppState();
  if (!result.app) {
    return (
      <Screen>
        <AppStateFallback result={result} />
      </Screen>
    );
  }
  return <ActivityContent app={result.app} result={result} />;
}

function ActivityContent({ app, result }: { app: AppState; result: AppStateResult }) {
  const sections = useMemo(() => toSections(activityDays(app)), [app]);

  return (
    <Screen>
      <View className="px-4 pb-3 pt-4">
        <Text className="font-bold text-3xl">Activity</Text>
      </View>
      <OfflineNote result={result} />
      {sections.length === 0 ? (
        <EmptyState title="No workouts yet" note={`Your workouts appear here after a sync with ${HEALTH_NAME}.`} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <View className="mx-4">
              <WorkoutRow w={item} />
            </View>
          )}
          renderSectionHeader={({ section }) => (
            <View className="bg-ink px-4 pb-1.5 pt-5">
              <Text className="font-semibold text-xs text-muted">{section.title}</Text>
            </View>
          )}
          stickySectionHeadersEnabled
          // NativeWind does not wrap SectionList, so the padding is a plain style.
          contentContainerStyle={{ paddingBottom: 24 }}
        />
      )}
    </Screen>
  );
}
