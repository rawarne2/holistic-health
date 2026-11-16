import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

export default function SignInScreen() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const { error: sendError } = await supabase.auth.signInWithOtp({ email: email.trim() });
    setBusy(false);
    if (sendError) {
      setError(sendError.message);
      return;
    }
    setCodeSent(true);
  }

  async function verifyCode() {
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'email',
    });
    setBusy(false);
    if (verifyError) {
      setError(verifyError.message);
    }
    // On success the session listener in SessionProvider switches to the tabs.
  }

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];
  const submitDisabled = busy || (codeSent ? code.trim() === '' : email.trim() === '');

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior="padding" style={styles.content}>
          <ThemedText type="subtitle">Sign in</ThemedText>
          <ThemedText themeColor="textSecondary">
            {codeSent ? `Enter the code sent to ${email.trim()}.` : 'We will email you a sign-in code.'}
          </ThemedText>

          {codeSent ? (
            <TextInput
              style={inputStyle}
              value={code}
              onChangeText={setCode}
              placeholder="Code from email"
              placeholderTextColor={theme.textSecondary}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoFocus
            />
          ) : (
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
          )}

          {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}

          <Pressable
            accessibilityRole="button"
            disabled={submitDisabled}
            style={submitDisabled ? styles.disabled : null}
            onPress={codeSent ? verifyCode : sendCode}>
            <ThemedView type="backgroundSelected" style={styles.button}>
              <ThemedText type="smallBold">
                {busy ? 'Working…' : codeSent ? 'Verify code' : 'Send code'}
              </ThemedText>
            </ThemedView>
          </Pressable>

          {codeSent ? (
            <Pressable accessibilityRole="button" onPress={() => setCodeSent(false)}>
              <ThemedText type="linkPrimary">Use a different email</ThemedText>
            </Pressable>
          ) : null}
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
