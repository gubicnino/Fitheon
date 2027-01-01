import { getGym } from '@fitheon/catalog';
import { Image } from 'expo-image';
import Plus from 'lucide-react-native/icons/plus';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import type { GymView, SlotRow } from '@/state/selectors';
import { MachineThumb } from '@/ui/MachineThumb';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

import type { Rect } from './art';
import { ART } from './art.generated';
import { pinsFor } from './gymLayout';
import { sceneFor, slotAt, type Scene, type SceneItem } from './sceneLayers';

const PIN_TARGET = 44;
const PIN_MARKER = 36;

type OnSlot = (slotId: string) => void;

const slotName = (slot: SlotRow) =>
  slot.quality === null ? `Empty slot ${slot.slotNumber}` : `Slot ${slot.slotNumber}, ${slot.machineName ?? ''}`;

const percent = ({ left, top, width, height }: Rect) =>
  ({
    position: 'absolute',
    left: `${left}%`,
    top: `${top}%`,
    width: `${width}%`,
    height: `${height}%`,
  }) as const;

/** A square of `size` points centred on a point given in percent. */
const centred = (x: number, y: number, size: number) =>
  ({
    position: 'absolute',
    left: `${x}%`,
    top: `${y}%`,
    width: size,
    height: size,
    marginLeft: -size / 2,
    marginTop: -size / 2,
  }) as const;

function EmptyMarker({ size, number }: { size: number; number?: number }) {
  return (
    <View
      className="items-center justify-center rounded-full border-2 border-dashed border-coin bg-ink/70"
      style={{ width: size, height: size }}>
      {number === undefined ? (
        <Plus size={Math.round(size * 0.55)} strokeWidth={3} color={colors.coin} />
      ) : (
        <Text className="font-bold text-sm text-coin tabular-nums">{number}</Text>
      )}
    </View>
  );
}

/** A machine without a picture: its icon. */
function IconMarker({ slot }: { slot: SlotRow }) {
  return (
    <View className="rounded-[14px] border-2 border-ink/60">
      <MachineThumb lineId={slot.lineId} quality={slot.quality} size={32} />
    </View>
  );
}

type SceneSlotProps = { item: SceneItem; markerSize: number; pressed: boolean; onSlot: OnSlot };

/** One slot of the rendered room. It is a button for screen readers only; taps go to the room. */
function SceneSlot({ item, markerSize, pressed, onSlot }: SceneSlotProps) {
  const { slot, x, y, drawn } = item;
  const open = () => onSlot(slot.slotId);
  const button = {
    accessible: true,
    accessibilityRole: 'button',
    accessibilityLabel: slotName(slot),
    accessibilityActions: [{ name: 'activate' }],
    onAccessibilityAction: open,
  } as const;
  const opacity = pressed ? 0.7 : 1;
  if (!drawn) {
    return (
      <View {...button} style={[centred(x, y, markerSize), { opacity, alignItems: 'center', justifyContent: 'center' }]}>
        {slot.quality === null ? <EmptyMarker size={markerSize} /> : <IconMarker slot={slot} />}
      </View>
    );
  }
  return (
    <>
      <Image source={drawn.source} accessible={false} style={[percent(drawn.box), { opacity }]} />
      <View {...button} style={percent(drawn.visible)} />
    </>
  );
}

/** The rendered room: floor, walls, then the slots from back to front. A tap opens the nearest slot. */
function RenderedGym({ scene, onSlot }: { scene: Scene; onSlot: OnSlot }) {
  const [width, setWidth] = useState(0);
  const [pressed, setPressed] = useState<string | null>(null);
  // Decided when the finger goes down, so the slot that lights up is the one that opens.
  const target = useRef<string | null>(null);
  const slotOf = ({ nativeEvent }: GestureResponderEvent) =>
    slotAt(scene, { x: nativeEvent.locationX, y: nativeEvent.locationY }, width)?.slotId ?? null;

  return (
    <View
      className="w-full max-w-[460px] self-center"
      style={{ aspectRatio: scene.aspect }}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {scene.floor !== null && <Image source={scene.floor} accessible={false} style={StyleSheet.absoluteFill} />}
      {scene.wall !== null && <Image source={scene.wall} accessible={false} style={StyleSheet.absoluteFill} />}
      {scene.items.map(item => (
        <SceneSlot
          key={item.slot.slotId}
          item={item}
          markerSize={scene.markerSize}
          pressed={pressed === item.slot.slotId}
          onSlot={onSlot}
        />
      ))}
      {/* On top of everything, so a tap's position is always relative to the whole room. */}
      <Pressable
        accessible={false}
        style={StyleSheet.absoluteFill}
        onPressIn={event => {
          target.current = slotOf(event);
          setPressed(target.current);
        }}
        onPressOut={() => setPressed(null)}
        onPress={() => {
          if (target.current !== null) onSlot(target.current);
        }}
      />
    </View>
  );
}

/** The gym's rendered room. A gym without art is a plain panel with a numbered pin per slot. */
export function GymScene({ view, onSlot }: { view: GymView; onSlot: OnSlot }) {
  const gym = getGym(view.gymId);
  if (!gym) return null;
  const scene = sceneFor(gym, view, ART);
  if (scene) return <RenderedGym scene={scene} onSlot={onSlot} />;

  const pins = pinsFor(gym);
  return (
    <View className="aspect-square w-full max-w-[460px] self-center bg-surface">
      {view.slots.map(slot => {
        const pin = pins[slot.slotId];
        if (!pin) return null;
        return (
          <Pressable
            key={slot.slotId}
            onPress={() => onSlot(slot.slotId)}
            accessibilityRole="button"
            accessibilityLabel={slotName(slot)}
            className="items-center justify-center active:opacity-70"
            style={centred(pin.x, pin.y, PIN_TARGET)}>
            {slot.quality === null ? <EmptyMarker size={PIN_MARKER} number={slot.slotNumber} /> : <IconMarker slot={slot} />}
          </Pressable>
        );
      })}
    </View>
  );
}
