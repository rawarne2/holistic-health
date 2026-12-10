import { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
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

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior="padding" style={styles.content}>
          <View style={styles.intro}>
            <ThemedText type="subtitle">Holistic Health</ThemedText>
            <ThemedText themeColor="textSecondary">Log meals and workouts in one place. Sign in to continue.</ThemedText>
          </View>

          <TextInput
            style={inputStyle}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={theme.textSecondary}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TextInput
            style={inputStyle}
            value={password}
            onChangeText={setPassword}
            placeholder={`Password (at least ${MIN_PASSWORD_LENGTH} characters)`}
            placeholderTextColor={theme.textSecondary}
            secureTextEntry
            textContentType="password"
            autoCapitalize="none"
            autoCorrect={false}
          />

          {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}
          {notice ? <ThemedText themeColor="textSecondary">{notice}</ThemedText> : null}

          <Button label={busy ? 'Signing in…' : 'Sign in'} disabled={disabled} onPress={signIn} />
          <Button label="Create account" kind="secondary" disabled={disabled} onPress={createAccount} />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  intro: { gap: Spacing.two, marginBottom: Spacing.three },
  input: { paddingHorizontal: Spacing.three, height: 50, borderRadius: Radius.control, fontSize: 17 },
});
