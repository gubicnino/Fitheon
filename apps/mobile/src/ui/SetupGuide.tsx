import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { HEALTH_NAME } from '@/health/healthName';

import { Text } from './Text';
import { colors } from './tokens';

// Each app's own help pages describe these steps (read in January 2027); menus can move.
// Strong: help.strongapp.io/article/147 · Hevy: help.hevyapp.com, "Hevy Not Syncing to Apple Health"
// Strava: support.strava.com/en-us/articles/15402024 · on Android /15401554
type App = { name: string; steps: readonly string[] };

const IOS_APPS: readonly App[] = [
  {
    name: 'Strong',
    steps: [
      'In Strong, go to Profile → Settings → App Integrations → Apple Health and tap Connect.',
      'Allow access, and leave Workouts on.',
      'Finish your next workout as usual, then open Fitheon.',
    ],
  },
  {
    name: 'Hevy',
    steps: [
      'In Hevy, open Profile, tap the gear icon, then Apple Health → Connect.',
      'Allow access to workouts.',
      'When you save a workout, keep Apple Health on under “Sync With”.',
    ],
  },
  {
    name: 'Strava',
    steps: [
      'In Strava, open the You tab, tap the settings icon, then Manage Apps and Devices → Health.',
      'Tap Connect and allow Workouts & Routes.',
      'Check that “Send to Health” is on. New activities are then saved to Apple Health.',
    ],
  },
  {
    name: 'Apple Watch',
    steps: [
      'Start any workout in the Workout app on your watch.',
      'It is saved to Apple Health automatically. There is nothing to switch on.',
    ],
  },
];

const ANDROID_APPS: readonly App[] = [
  {
    name: 'Hevy',
    steps: [
      'In Hevy, go to Settings → Integrations → Manage. This opens Health Connect.',
      'Open App permissions, select Hevy and allow it to write exercise.',
      'When you save a workout, keep Health Connect on under “Sync with”.',
    ],
  },
  {
    name: 'Strava',
    steps: [
      'In Strava, open the You tab, tap the gear icon, then Manage Apps and Devices → Health Connect.',
      'Follow the prompts and allow access.',
      'Activities recorded with GPS are then saved to Health Connect.',
    ],
  },
  {
    name: 'Another app or a watch',
    steps: [
      'Look for Health Connect in the settings of your workout or watch app, and switch it on.',
      'Allow it to write exercise.',
      'Finish your next workout as usual, then open Fitheon.',
    ],
  },
];

const APPS = Platform.OS === 'android' ? ANDROID_APPS : IOS_APPS;

/** The apps the guide covers, in a phrase. */
export const GUIDE_APPS =
  Platform.OS === 'android' ? 'Hevy, Strava or another app' : 'Strong, Hevy, Strava or Apple Watch';

type Props = {
  title: string;
  /** The buttons under the guide. */
  children?: ReactNode;
};

/** How to make the common workout apps save to the phone's health store. One app is open at a time. */
export function SetupGuide({ title, children }: Props) {
  const [open, setOpen] = useState<string | null>(APPS[0]?.name ?? null);
  return (
    <>
      <ScrollView className="flex-1" contentContainerClassName="px-6 pb-6 pt-4">
        <Text className="font-bold text-3xl leading-tight" accessibilityRole="header">
          {title}
        </Text>
        <Text className="mt-3 text-base text-muted">
          Fitheon reads workouts from {HEALTH_NAME}. Most logging apps can save there, but some need it switched on.
        </Text>

        <View className="mt-8 border-t border-line">
          {APPS.map(app => {
            const expanded = open === app.name;
            const Chevron = expanded ? ChevronUp : ChevronDown;
            return (
              <View key={app.name} className="border-b border-line">
                <Pressable
                  onPress={() => setOpen(expanded ? null : app.name)}
                  accessibilityRole="button"
                  accessibilityLabel={app.name}
                  accessibilityHint={expanded ? 'Hides the steps' : 'Shows the steps'}
                  accessibilityState={{ expanded }}
                  className="min-h-[44px] flex-row items-center justify-between py-4 active:opacity-70">
                  <Text className="font-semibold text-base">{app.name}</Text>
                  <Chevron size={18} color={colors.muted} />
                </Pressable>
                {expanded && (
                  <View className="gap-3 pb-5">
                    {app.steps.map((step, i) => (
                      <View key={step} className="flex-row gap-3" accessible>
                        <View className="h-6 w-6 items-center justify-center rounded-full bg-raised">
                          <Text className="font-semibold text-xs" style={{ fontVariant: ['tabular-nums'] }}>
                            {i + 1}
                          </Text>
                        </View>
                        <Text className="min-w-0 flex-1 pt-0.5 text-sm leading-relaxed text-muted">{step}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </View>
        <Text className="mt-4 text-xs text-faint">
          Workouts typed in by hand don&apos;t earn rewards.
        </Text>
      </ScrollView>
      {children}
    </>
  );
}
