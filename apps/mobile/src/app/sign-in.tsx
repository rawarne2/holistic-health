import { useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

const MIN_PASSWORD_LENGTH = 6;

/**
 * Email + password sign-in. Emailed sign-in codes need a custom Supabase email
 * template, which is a paid feature, so codes and Sign in with Apple come later.
 */
export default function SignInScreen() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<'signIn' | 'create'>('signIn');
  const [showPassword, setShowPassword] = useState(false);

  function switchMode(next: 'signIn' | 'create') {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  const credentials = { email: email.trim(), password };
  const disabled = busy || credentials.email === '' || password.length < MIN_PASSWORD_LENGTH;

  async function signIn() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: signInError } = await supabase.auth.signInWithPassword(credentials);
    setBusy(false);
    if (signInError) {
      setError(
        signInError.code === 'email_not_confirmed'
          ? 'Confirm your email first: open the link we sent you, then sign in.'
          : signInError.message,
      );
    }
    // On success the session listener in SessionProvider switches to the tabs.
  }

  async function createAccount() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { data, error: signUpError } = await supabase.auth.signUp(credentials);
    setBusy(false);
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    if (!data.session) {
      setNotice('Account created. Open the confirmation link in your email, then sign in.');
    }
  }

  const creating = mode === 'create';
  const fieldStyle = [styles.input, { color: theme.text }];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets>
          <View style={styles.brand}>
            <ThemedView type="accent" style={styles.mark}>
              <SymbolView name={{ ios: 'heart.fill', android: 'favorite', web: 'favorite' }} size={28} tintColor={theme.onAccent} />
            </ThemedView>
            <ThemedText type="subtitle">Holistic Health</ThemedText>
            <ThemedText themeColor="textSecondary">Meals and workouts, logged in one place.</ThemedText>
          </View>

          <View style={styles.modes} accessibilityRole="tablist">
            <Chip label="Sign in" role="tab" selected={!creating} onPress={() => switchMode('signIn')} />
            <Chip label="Create account" role="tab" selected={creating} onPress={() => switchMode('create')} />
          </View>

          <ThemedView type="backgroundElement" style={styles.form}>
            <View style={styles.field}>
              <ThemedText type="small" themeColor="textSecondary">
                Email
              </ThemedText>
              <TextInput
                style={fieldStyle}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={theme.textSecondary}
                keyboardType="email-address"
                textContentType={creating ? 'username' : 'emailAddress'}
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
                accessibilityLabel="Email"
              />
            </View>
            <View style={[styles.field, styles.divided, { borderTopColor: theme.separator }]}>
              <ThemedText type="small" themeColor="textSecondary">
                Password
              </ThemedText>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[fieldStyle, styles.passwordInput]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={creating ? `At least ${MIN_PASSWORD_LENGTH} characters` : 'Your password'}
                  placeholderTextColor={theme.textSecondary}
                  secureTextEntry={!showPassword}
                  textContentType={creating ? 'newPassword' : 'password'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={() => {
                    if (!disabled) void (creating ? createAccount() : signIn());
                  }}
                  accessibilityLabel="Password"
                />
                <IconButton
                  icon={showPassword ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' } : { ios: 'eye', android: 'visibility', web: 'visibility' }}
                  label={showPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowPassword(!showPassword)}
                />
              </View>
            </View>
          </ThemedView>

          {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}
          {notice ? <ThemedText themeColor="textSecondary">{notice}</ThemedText> : null}

          <Button
            label={busy ? (creating ? 'Creating account…' : 'Signing in…') : creating ? 'Create account' : 'Sign in'}
            disabled={disabled}
            onPress={() => void (creating ? createAccount() : signIn())}
          />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.six, gap: Spacing.four },
  brand: { gap: Spacing.two },
  mark: { width: 56, height: 56, borderRadius: Radius.card, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  form: { borderRadius: Radius.card, paddingHorizontal: Spacing.three },
  field: { paddingVertical: Spacing.two, gap: Spacing.half },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  input: { fontSize: 17, minHeight: 32, padding: 0 },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  passwordInput: { flex: 1 },
});
