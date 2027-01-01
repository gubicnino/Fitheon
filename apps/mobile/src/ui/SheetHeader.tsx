import { router } from 'expo-router';
import X from 'lucide-react-native/icons/x';
import { Pressable, View } from 'react-native';

import { Text } from './Text';
import { colors } from './tokens';

/** The top of a form sheet: a title, a line under it, and the close button. */
export function SheetHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View className="flex-row items-start justify-between gap-3 px-5 pb-3 pt-4">
      <View className="min-w-0 flex-1">
        <Text className="font-bold text-xl" numberOfLines={1}>
          {title}
        </Text>
        <Text className="mt-1 text-sm text-muted">{subtitle}</Text>
      </View>
      <Pressable
        // A second tap during the closing animation finds nothing left to close.
        onPress={() => {
          if (router.canGoBack()) router.back();
        }}
        hitSlop={8}
        className="h-8 w-8 items-center justify-center rounded-full bg-raised active:opacity-60"
        accessibilityRole="button"
        accessibilityLabel="Close">
        <X size={16} color={colors.muted} />
      </Pressable>
    </View>
  );
}
