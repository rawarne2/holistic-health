import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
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
          <ThemedText type="subtitle">Sign in</ThemedText>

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

          {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}
          {notice ? <ThemedText themeColor="textSecondary">{notice}</ThemedText> : null}

          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            style={disabled ? styles.disabled : null}
            onPress={signIn}>
            <ThemedView type="backgroundSelected" style={styles.button}>
              <ThemedText type="smallBold">{busy ? 'Working…' : 'Sign in'}</ThemedText>
            </ThemedView>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            style={disabled ? styles.disabled : null}
            onPress={createAccount}>
            <ThemedView type="backgroundElement" style={styles.button}>
              <ThemedText type="smallBold">Create account</ThemedText>
            </ThemedView>
          </Pressable>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  button: { padding: Spacing.three, borderRadius: Spacing.three, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  error: { color: '#D92D20' },
});
