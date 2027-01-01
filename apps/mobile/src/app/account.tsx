// Save your progress / Log in: an email, then the 6-digit code sent to it. A new email is attached
// to this phone's player. A known email logs in to its account; when both the phone and the account
// have a gym, the player chooses one. Opened from Settings, the gym screen's popup and the onboarding.
import type { Snapshot } from '@fitheon/contract';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import X from 'lucide-react-native/icons/x';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorMessage } from '@/server/api';
import { finishLogin, readGame } from '@/server/account';
import { SNAPSHOT_KEY } from '@/server/hooks';
import { confirmCode, loginErrorMessage, requestCode } from '@/server/login';
import type { CodeKind } from '@/server/login';
import { ACTIVITY_LIMIT } from '@/server/snapshot';
import { createAccountClient, supabase } from '@/server/supabase';
import { gymSummary, loginOutcome } from '@/state/login';
import { Button } from '@/ui/Button';
import { GymChoice } from '@/ui/GymChoice';
import { Text } from '@/ui/Text';
import { colors } from '@/ui/tokens';

const RESEND_AFTER_MS = 60_000;
/** The longest address email allows. */
const EMAIL_MAX_LENGTH = 254;

type Keep = 'phone' | 'account';

type Step =
  | { kind: 'email' }
  | { kind: 'code'; email: string; codeKind: CodeKind }
  /** The account is signed in on the account client; both games are being read or were read. */
  | { kind: 'compare'; email: string }
  | { kind: 'choice'; phone: Snapshot; account: Snapshot }
  | { kind: 'done'; title: string; text: string };

const SAVED = { title: 'Your gym is saved', text: 'Log in with this email on any phone to get it back.' };

function describe(snapshot: Snapshot): string {
  const { level, machines } = gymSummary(snapshot);
  return `level ${level}, ${machines} ${machines === 1 ? 'machine' : 'machines'}`;
}

function ErrorNote({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <View className="mt-4 rounded-xl bg-danger/[.12] px-3 py-2" accessibilityLiveRegion="polite">
      <Text className="text-sm text-danger">{text}</Text>
    </View>
  );
}

/** A text link with a 44-point touch target. */
function LinkButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      className="min-h-[44px] items-center justify-center px-2 active:opacity-60">
      <Text className={`font-medium text-sm ${disabled ? 'text-faint' : 'text-muted'}`}>{label}</Text>
    </Pressable>
  );
}

/**
 * A one-line input. iOS draws the text of a TextInput off-center when it has a line height (as
 * Tailwind's text-lg sets), so the size comes from fontSize alone with a fixed height and no vertical
 * padding: the text then sits in the middle, with the same space above and below.
 */
function Field({ style, onFocus, onBlur, ...props }: ComponentProps<typeof TextInput>) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={colors.faint}
      selectionColor={colors.coin}
      cursorColor={colors.coin}
      className={`mt-6 h-14 rounded-2xl border bg-surface px-4 text-fg ${focused ? 'border-coin' : 'border-line'}`}
      style={[{ fontFamily: 'Rubik_500Medium', fontSize: 18, paddingVertical: 0, textAlignVertical: 'center' }, style]}
      onFocus={e => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={e => {
        setFocused(false);
        onBlur?.(e);
      }}
      {...props}
    />
  );
}

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'send' | 'confirm' | 'read' | Keep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // The account client lives only as long as this screen: closing it forgets the login.
  const account = useRef<SupabaseClient | null>(null);
  // `busy` comes from the last render; two taps in one frame both see null. The ref does not.
  const running = useRef(false);

  // Ticks once a second while "Send a new code" is waiting.
  useEffect(() => {
    if (resendAt <= nowMs) return;
    const timer = setTimeout(() => setNowMs(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [resendAt, nowMs]);

  useEffect(() => () => {
    account.current = null;
  }, []);

  const exclusive = async (kind: NonNullable<typeof busy>, work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(kind);
    setError(null);
    try {
      await work();
    } catch (e) {
      console.warn(`Fitheon: login step ${kind} failed`, e);
      setError(loginErrorMessage('auth'));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const accountClient = (): SupabaseClient | null => {
    account.current ??= createAccountClient();
    return account.current;
  };

  const sendCode = (address: string) =>
    void exclusive('send', async () => {
      const client = accountClient();
      if (!supabase || !client) {
        setError(errorMessage('internal'));
        return;
      }
      const sent = await requestCode(supabase.auth, client.auth, address);
      if (!sent.ok) {
        setError(loginErrorMessage(sent.error));
        return;
      }
      const normalized = address.trim().toLowerCase();
      setCode('');
      setStep({ kind: 'code', email: normalized, codeKind: sent.kind });
      setResendAt(Date.now() + RESEND_AFTER_MS);
      setNowMs(Date.now());
    });

  /**
   * Carries out the choice, then closes this screen and reads the game again, so the gym that was
   * kept opens. Closing comes first: once the game is read, a login from the onboarding swaps the
   * onboarding for the tabs, and that rebuilds this screen (back on its first step) if it is open.
   */
  const runFinish = async (keep: Keep) => {
    const client = account.current;
    if (!client) {
      setError(errorMessage('internal'));
      return;
    }
    const result = await finishLogin(client, keep);
    if (!result.ok) {
      setError(result.error === 'network' ? errorMessage('network') : 'Both gyms are still there. Try again.');
      return;
    }
    account.current = null;
    close();
    await queryClient.resetQueries({ queryKey: SNAPSHOT_KEY });
  };

  /** Reads both games, each with its own session, and asks only when both have something to lose. */
  const runCompare = async (address: string) => {
    const client = account.current;
    if (!supabase || !client) {
      setError(errorMessage('internal'));
      return;
    }
    setStep({ kind: 'compare', email: address });
    const [phone, saved] = await Promise.all([readGame(supabase), readGame(client)]);
    if (!phone.ok || !saved.ok) {
      const offline = (!phone.ok && phone.error === 'network') || (!saved.ok && saved.error === 'network');
      setError(errorMessage(offline ? 'network' : 'internal'));
      return;
    }
    const outcome = loginOutcome(phone.snapshot, saved.snapshot);
    if (outcome === 'ask' && phone.snapshot && saved.snapshot) {
      setStep({ kind: 'choice', phone: phone.snapshot, account: saved.snapshot });
      return;
    }
    await runFinish(outcome === 'keep_phone' ? 'phone' : 'account');
  };

  const finish = (keep: Keep) => void exclusive(keep, () => runFinish(keep));
  const compare = (address: string) => void exclusive('read', () => runCompare(address));

  const confirm = (current: Extract<Step, { kind: 'code' }>) =>
    void exclusive('confirm', async () => {
      const auth = current.codeKind === 'new_email' ? supabase?.auth : account.current?.auth;
      if (!auth) {
        setError(errorMessage('internal'));
        return;
      }
      const confirmed = await confirmCode(auth, current.codeKind, current.email, code);
      if (!confirmed.ok) {
        setError(loginErrorMessage(confirmed.error));
        return;
      }
      if (current.codeKind === 'new_email') {
        account.current = null;
        setStep({ kind: 'done', ...SAVED });
        return;
      }
      await runCompare(current.email);
    });

  const askToDelete = (keep: Keep, choice: Extract<Step, { kind: 'choice' }>) => {
    const message =
      keep === 'phone'
        ? `Delete the gym in your account (${describe(choice.account)})? This cannot be undone.`
        : `Delete the gym on this phone (${describe(choice.phone)})? This cannot be undone.`;
    Alert.alert(keep === 'phone' ? 'Keep this gym?' : 'Use this gym?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => finish(keep) },
    ]);
  };

  const waitS = Math.ceil((resendAt - nowMs) / 1000);

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-ink"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ paddingBottom: insets.bottom }}>
      <View className="flex-row justify-end px-2 pt-2">
        <Pressable
          onPress={close}
          disabled={busy === 'phone' || busy === 'account'}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          className="h-11 w-11 items-center justify-center rounded-full active:bg-surface">
          <X size={22} color={colors.muted} />
        </Pressable>
      </View>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-6 pb-8"
        keyboardShouldPersistTaps="handled">
        {step.kind === 'email' && (
          <>
            <Text className="font-bold text-3xl" accessibilityRole="header">
              Save your progress
            </Text>
            <Text className="mt-3 text-base leading-relaxed text-muted">
              Enter your email and we will send you a code. If you already have an account, this logs you in.
            </Text>
            <Field
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              maxLength={EMAIL_MAX_LENGTH}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={() => sendCode(email)}
              editable={busy === null}
              accessibilityLabel="Email"
            />
            <ErrorNote text={error} />
            <View className="mt-6 min-h-[44px] items-start">
              <Button label="Send code" onPress={() => sendCode(email)} loading={busy === 'send'} />
            </View>
          </>
        )}

        {step.kind === 'code' && (
          <>
            <Text className="font-bold text-3xl" accessibilityRole="header">
              Check your email
            </Text>
            <Text className="mt-3 text-base leading-relaxed text-muted">Code sent to {step.email}</Text>
            <Field
              value={code}
              onChangeText={text => setCode(text.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={() => confirm(step)}
              editable={busy === null}
              accessibilityLabel="6-digit code"
              style={{ fontFamily: 'Rubik_600SemiBold', fontSize: 22, letterSpacing: 6 }}
            />
            <ErrorNote text={error} />
            <View className="mt-6 min-h-[44px] items-start">
              <Button
                label="Confirm"
                onPress={() => confirm(step)}
                disabled={code.length !== 6}
                loading={busy === 'confirm'}
              />
            </View>
            <View className="mt-4 flex-row flex-wrap items-center gap-2">
              <LinkButton
                label={waitS > 0 ? `Send a new code (${waitS} s)` : 'Send a new code'}
                onPress={() => sendCode(step.email)}
                disabled={busy !== null || waitS > 0}
              />
              <LinkButton
                label="Change email"
                onPress={() => {
                  account.current = null;
                  setError(null);
                  setStep({ kind: 'email' });
                }}
                disabled={busy !== null}
              />
            </View>
          </>
        )}

        {step.kind === 'compare' && (
          <>
            <Text className="font-bold text-3xl" accessibilityRole="header">
              Logging in
            </Text>
            <Text className="mt-3 text-base leading-relaxed text-muted">
              {busy !== null ? 'Opening your account…' : 'Nothing has changed on this phone or in your account.'}
            </Text>
            <ErrorNote text={error} />
            {busy === null && (
              <View className="mt-6 flex-row flex-wrap items-center gap-2">
                <Button label="Try again" onPress={() => compare(step.email)} />
                <LinkButton label="Cancel, change nothing" onPress={close} />
              </View>
            )}
          </>
        )}

        {step.kind === 'choice' && (
          <>
            <Text className="font-bold text-3xl" accessibilityRole="header">
              This email already has a gym
            </Text>
            <Text className="mt-3 text-base leading-relaxed text-muted">
              You can keep one. The other is deleted for good.
            </Text>
            <View className="mt-6">
              <GymChoice
                pending={busy === 'phone' || busy === 'account' ? busy : null}
                phone={{
                  title: 'On this phone',
                  summary: gymSummary(step.phone),
                  workoutsCapped: step.phone.workouts.length >= ACTIVITY_LIMIT,
                  action: 'Keep this gym',
                  onChoose: () => askToDelete('phone', step),
                }}
                account={{
                  title: 'In your account',
                  summary: gymSummary(step.account),
                  workoutsCapped: step.account.workouts.length >= ACTIVITY_LIMIT,
                  action: 'Use this gym',
                  onChoose: () => askToDelete('account', step),
                }}
              />
            </View>
            <ErrorNote text={error} />
            <View className="mt-4 items-center">
              <LinkButton label="Cancel, change nothing" onPress={close} disabled={busy !== null} />
            </View>
          </>
        )}

        {step.kind === 'done' && (
          <>
            <Text className="font-bold text-3xl" accessibilityRole="header">
              {step.title}
            </Text>
            <Text className="mt-3 text-base leading-relaxed text-muted">{step.text}</Text>
            <View className="mt-6 min-h-[44px] items-start">
              <Button label="Done" onPress={close} />
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
