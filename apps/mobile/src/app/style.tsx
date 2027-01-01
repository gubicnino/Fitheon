import type { GymId, StyleKind } from '@fitheon/catalog';
import type { Action } from '@fitheon/game';
import { Image } from 'expo-image';
import Check from 'lucide-react-native/icons/check';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ART } from '@/gym/art.generated';
import { swatchFor } from '@/gym/styleSwatch';
import { errorMessage, isActionError } from '@/server/api';
import { useAppState, useGameAction, useReadAppState, type AppStateResult } from '@/server/hooks';
import type { AppState } from '@/state/appState';
import { styleFailureReason, styleSheetView, type StyleOption } from '@/state/styleSheet';
import { Button } from '@/ui/Button';
import { CoinIcon } from '@/ui/CoinIcon';
import { formatNumber } from '@/ui/labels';
import { OfflineNote } from '@/ui/OfflineNote';
import { SheetHeader } from '@/ui/SheetHeader';
import { AppStateFallback } from '@/ui/StateView';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

const KINDS: { kind: StyleKind; label: string }[] = [
  { kind: 'floor', label: 'Floor' },
  { kind: 'wall', label: 'Wall' },
];

function KindTabs({ value, onChange }: { value: StyleKind; onChange(kind: StyleKind): void }) {
  return (
    <View className="flex-row rounded-xl bg-raised p-1" accessibilityRole="tablist">
      {KINDS.map(({ kind, label }) => {
        const selected = kind === value;
        return (
          <Pressable
            key={kind}
            onPress={() => onChange(kind)}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            hitSlop={{ top: 4, bottom: 4 }}
            className={`flex-1 items-center rounded-lg py-2.5 ${selected ? 'bg-surface' : 'active:opacity-70'}`}>
            <Text className={`font-semibold text-sm ${selected ? 'text-fg' : 'text-muted'}`}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type TileProps = {
  gymId: GymId;
  kind: StyleKind;
  option: StyleOption;
  busy: boolean;
  loading: boolean;
  onSet(): void;
  onBuy(): void;
};

/** One style: a close-up of it, its name, and its price or that it is owned. Tapping an owned one applies it. */
function StyleTile({ gymId, kind, option, busy, loading, onSet, onBuy }: TileProps) {
  const [size, setSize] = useState(0);
  const { styleId, name, price, owned, active, blocked, reason } = option;
  const swatch = size > 0 ? swatchFor(ART, gymId, { id: styleId, kind }, size) : null;
  return (
    <View className="flex-1">
      <Pressable
        onPress={onSet}
        // An unowned style is bought with its price button only, so a stray tap costs nothing.
        disabled={!owned || active || busy}
        accessible={owned}
        accessibilityRole="button"
        accessibilityLabel={active ? `${name}, in use` : owned ? `Use ${name}` : name}
        accessibilityState={{ selected: active, disabled: active || busy, busy: loading }}
        className={`rounded-[18px] border-2 p-0.5 active:opacity-70 ${active ? 'border-fg' : 'border-transparent'}`}>
        <View
          className="aspect-square w-full overflow-hidden rounded-[14px] bg-raised"
          onLayout={event => setSize(event.nativeEvent.layout.width)}>
          {swatch !== null && (
            <Image source={swatch.source} accessible={false} style={[{ position: 'absolute' }, swatch.box]} />
          )}
          {active && (
            <View className="absolute right-2 top-2 h-6 w-6 items-center justify-center rounded-full bg-fg">
              <Check size={14} strokeWidth={3} color={colors.ink} />
            </View>
          )}
          {owned && loading && (
            <View className="absolute inset-0 items-center justify-center bg-ink/60">
              <ActivityIndicator color={colors.fg} />
            </View>
          )}
        </View>
      </Pressable>
      <View className="flex-1 px-1">
        <Text className="mt-2 font-medium text-sm">{name}</Text>
        {owned ? (
          <Text className="mt-1 text-xs text-muted">{active ? 'In use' : 'Owned'}</Text>
        ) : (
          <View className="mt-auto items-start pt-2">
            <Button
              label={formatNumber(price)}
              icon={<CoinIcon size={14} />}
              disabled={blocked !== null || busy}
              loading={loading}
              onPress={onBuy}
              accessibilityLabel={`Buy ${name} for ${formatNumber(price)} coins`}
            />
          </View>
        )}
        {reason !== null && <Text className="mt-1 text-xs text-muted">{reason}</Text>}
      </View>
    </View>
  );
}

/** The style sheet: buy a floor or a wall for the open gym, or switch between the owned ones. */
export default function StyleSheetScreen() {
  const result = useAppState();
  if (!result.app) {
    return (
      <View className="flex-1 bg-surface pt-3">
        <AppStateFallback result={result} />
      </View>
    );
  }
  return <StyleSheetContent app={result.app} result={result} />;
}

function StyleSheetContent({ app, result: appState }: { app: AppState; result: AppStateResult }) {
  const insets = useSafeAreaInsets();
  const view = useMemo(() => styleSheetView(app), [app]);
  const [kind, setKind] = useState<StyleKind>('floor');
  const action = useGameAction();
  const readAppState = useReadAppState();
  const [error, setError] = useState<string | null>(null);
  /** The style of the running call, so that one shows the spinner. */
  const [pressed, setPressed] = useState<string | null>(null);
  // `action.pending` comes from the last render; two taps in one frame both see false. The ref does not.
  const running = useRef(false);

  // The sheet stays open after a change, so the room behind it shows the new style and the player
  // can try another. The server decides; nothing changes here before its answer (D6).
  const run = async (gameAction: Extract<Action, { styleId: string }>) => {
    if (running.current) return;
    running.current = true;
    setError(null);
    setPressed(gameAction.styleId);
    const result = await action
      .run(gameAction)
      .catch((e: unknown) => {
        console.warn('Fitheon: a style action failed', e);
        return { ok: false, error: 'internal' } as const;
      })
      .finally(() => {
        running.current = false;
      });
    setPressed(null);
    if (result.ok) return;
    setError(
      isActionError(result.error)
        ? styleFailureReason(readAppState() ?? app, gameAction.styleId, result.error)
        : errorMessage(result.error),
    );
  };

  return (
    <ScrollView
      className="flex-1 bg-surface"
      stickyHeaderIndices={[0]}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
      <View className="bg-surface pt-3">
        <SheetHeader title={`${view.gymName} style`} subtitle="Owned styles switch for free" />
        <OfflineNote result={appState} />
        {error !== null && (
          <View className="mx-5 mb-2 rounded-xl bg-danger/[.12] px-3 py-2" accessibilityLiveRegion="polite">
            <Text className="text-sm text-danger">{error}</Text>
          </View>
        )}
      </View>
      <View className="px-5">
        <KindTabs value={kind} onChange={setKind} />
        <View className="mt-4 flex-row gap-2">
          {view[kind].map(option => {
            const target = { gymId: view.gymId, styleId: option.styleId };
            return (
              <StyleTile
                key={option.styleId}
                gymId={view.gymId}
                kind={kind}
                option={option}
                busy={action.pending}
                loading={pressed === option.styleId}
                onSet={() => void run({ type: 'set_style', ...target })}
                onBuy={() => void run({ type: 'buy_style', ...target })}
              />
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}
