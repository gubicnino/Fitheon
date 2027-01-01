import type { Quality } from '@fitheon/catalog';
import { Image } from 'expo-image';
import type { LucideIcon } from 'lucide-react-native';
import Activity from 'lucide-react-native/icons/activity';
import Archive from 'lucide-react-native/icons/archive';
import ArrowUpFromLine from 'lucide-react-native/icons/arrow-up-from-line';
import Bike from 'lucide-react-native/icons/bike';
import Cable from 'lucide-react-native/icons/cable';
import ChevronsUp from 'lucide-react-native/icons/chevrons-up';
import Cog from 'lucide-react-native/icons/cog';
import ConciergeBell from 'lucide-react-native/icons/concierge-bell';
import Dumbbell from 'lucide-react-native/icons/dumbbell';
import Footprints from 'lucide-react-native/icons/footprints';
import Grid2x2 from 'lucide-react-native/icons/grid-2x2';
import Plus from 'lucide-react-native/icons/plus';
import RectangleHorizontal from 'lucide-react-native/icons/rectangle-horizontal';
import Sofa from 'lucide-react-native/icons/sofa';
import Sprout from 'lucide-react-native/icons/sprout';
import Tv from 'lucide-react-native/icons/tv';
import Weight from 'lucide-react-native/icons/weight';
import { View } from 'react-native';

import { cropTo, spriteFor } from '@/gym/art';
import { ART } from '@/gym/art.generated';

import { colors } from './tokens';

// Icons by line id for machines without a sprite. Presentation only: a line that is not
// listed here (a new catalog line) shows the fallback icon.
const ICON: Record<string, LucideIcon> = {
  dumbbell_rack: Dumbbell,
  adjustable_bench: RectangleHorizontal,
  bench_press: Weight,
  exercise_bike: Bike,
  squat_rack: Grid2x2,
  calisthenics_bar: ArrowUpFromLine,
  treadmill: Footprints,
  rowing_machine: Activity,
  cable_machine: Cable,
  stair_master: ChevronsUp,
  plant: Sprout,
  wall_tv: Tv,
  sofa: Sofa,
  lockers: Archive,
  reception_desk: ConciergeBell,
};
const MACHINE_FALLBACK: LucideIcon = Cog;

// The design mixes 14% of the tier colour into the surface colour; a 14% tint
// layered over bg-surface gives the same result.
const TINT_CLASS: Record<Quality, string> = {
  1: 'bg-q1/[.14]',
  2: 'bg-q2/[.14]',
  3: 'bg-q3/[.14]',
  4: 'bg-q4/[.14]',
};

const ICON_COLOR: Record<Quality, string> = {
  1: colors.q1,
  2: colors.q2,
  3: colors.q3,
  4: colors.q4,
};

type Props = { lineId: string | null; quality: Quality | null; size?: number; dimmed?: boolean };

/**
 * A machine's picture, or its icon when there is none, tinted by its quality. A null lineId or
 * quality is an empty slot.
 */
export function MachineThumb({ lineId, quality, size = 44, dimmed = false }: Props) {
  const Icon = lineId === null ? Plus : (ICON[lineId] ?? MACHINE_FALLBACK);
  const isEmpty = quality === null;
  const sprite = lineId !== null && quality !== null ? spriteFor(ART, lineId, quality) : null;
  return (
    <View
      className={`items-center justify-center overflow-hidden rounded-xl ${isEmpty ? 'bg-raised' : 'bg-surface'}`}
      style={{ width: size, height: size, opacity: dimmed ? 0.45 : 1 }}>
      {!isEmpty && <View className={`absolute inset-0 ${TINT_CLASS[quality]}`} />}
      {sprite ? (
        <Image source={sprite.source} style={[{ position: 'absolute' }, cropTo(sprite, size)]} />
      ) : (
        <Icon
          size={Math.round(size * 0.46)}
          strokeWidth={2}
          color={isEmpty ? colors.faint : ICON_COLOR[quality]}
        />
      )}
    </View>
  );
}
