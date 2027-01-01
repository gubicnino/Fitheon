// The setup guide, opened from Settings. The onboarding has its own, with a button to check again.
import { router } from 'expo-router';
import X from 'lucide-react-native/icons/x';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SetupGuide } from '@/ui/SetupGuide';
import { colors } from '@/ui/tokens';

function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/settings');
}

export default function SetupGuideScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-ink" style={{ paddingBottom: insets.bottom }}>
      <View className="flex-row justify-end px-2 pt-2">
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          className="h-11 w-11 items-center justify-center rounded-full active:bg-surface">
          <X size={22} color={colors.muted} />
        </Pressable>
      </View>
      <SetupGuide title="Connect a workout app" />
    </View>
  );
}
