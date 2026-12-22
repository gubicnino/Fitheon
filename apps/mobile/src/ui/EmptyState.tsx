import { View } from 'react-native';

import { Text } from './Text';

/** In place of a list that has nothing in it yet: what is missing and how it gets filled. */
export function EmptyState({ title, note }: { title: string; note: string }) {
  return (
    <View className="flex-1 items-center justify-center px-8 py-12" accessible accessibilityLabel={`${title}. ${note}`}>
      <Text className="font-semibold text-lg">{title}</Text>
      <Text className="mt-1 text-center text-sm text-muted">{note}</Text>
    </View>
  );
}
