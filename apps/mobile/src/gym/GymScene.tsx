import { getGym, type GymId } from '@fitheon/catalog';
import { Image, type ImageSource } from 'expo-image';
import { Plus } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import type { SlotRow } from '@/state/selectors';
import { MachineThumb } from '@/ui/MachineThumb';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

import { pinsFor } from './gymLayout';

// Placeholder art until milestone 5. Only the Garage has a picture; a gym without
// one shows a plain panel with a numbered pin per slot.
const SCENES: Partial<Record<GymId, { picture: ImageSource; label: string }>> = {
  garage: {
    picture: require('../../assets/images/gyms/garage.jpg'),
    label: 'Your garage gym',
  },
};

const PIN_TARGET = 44;

type Props = { gymId: GymId; slots: SlotRow[]; onSlot(slotId: string): void };

/** The gym picture, or a plain panel, with one tappable pin per slot. */
export function GymScene({ gymId, slots, onSlot }: Props) {
  const gym = getGym(gymId);
  if (!gym) return null;
  const scene = SCENES[gymId];
  const pins = pinsFor(gym);

  return (
    <View className="aspect-square w-full max-w-[460px] self-center">
      {scene ? (
        <Image
          source={scene.picture}
          contentFit="cover"
          accessibilityLabel={scene.label}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <View className="h-full w-full bg-surface" />
      )}
      {slots.map(slot => {
        const pin = pins[slot.slotId];
        if (!pin) return null;
        const empty = slot.quality === null;
        return (
          <Pressable
            key={slot.slotId}
            onPress={() => onSlot(slot.slotId)}
            accessibilityRole="button"
            accessibilityLabel={
              empty ? `Empty slot ${slot.slotNumber}` : (slot.machineName ?? '')
            }
            className="absolute items-center justify-center active:opacity-70"
            style={{
              left: `${pin.x}%`,
              top: `${pin.y}%`,
              width: PIN_TARGET,
              height: PIN_TARGET,
              marginLeft: -PIN_TARGET / 2,
              marginTop: -PIN_TARGET / 2,
            }}>
            {empty ? (
              <View className="h-9 w-9 items-center justify-center rounded-full border-2 border-dashed border-coin bg-ink/70">
                {scene ? (
                  <Plus size={20} strokeWidth={3} color={colors.coin} />
                ) : (
                  <Text className="font-bold text-sm text-coin tabular-nums">{slot.slotNumber}</Text>
                )}
              </View>
            ) : (
              <View className="rounded-[14px] border-2 border-ink/60">
                <MachineThumb lineId={slot.lineId} quality={slot.quality} size={32} />
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
