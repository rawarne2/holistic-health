import { Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/ctx/session';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const { session } = useSession();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content}>
        <ThemedText type="subtitle">Profile</ThemedText>
        <ThemedText themeColor="textSecondary">{session?.user.email ?? 'Signed in'}</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => supabase.auth.signOut()}>
          <ThemedView type="backgroundElement" style={styles.button}>
            <ThemedText>Sign out</ThemedText>
          </ThemedView>
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: Spacing.four, gap: Spacing.three },
  button: { padding: Spacing.three, borderRadius: Spacing.three, alignItems: 'center' },
});
