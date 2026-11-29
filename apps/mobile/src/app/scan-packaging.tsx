import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/** Scan packaging: the barcode first, or the nutrition label. With `replace`, the scanned food takes that tray item's place. */
export default function ScanPackagingScreen() {
  const { replace } = useLocalSearchParams<{ replace?: string }>();
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}>
          <ThemedText type="linkPrimary">Close</ThemedText>
        </Pressable>
        <ThemedText type="subtitle">Scan packaging</ThemedText>
        <Button label="Scan barcode" onPress={() => router.replace({ pathname: '/barcode-scan', params: replace ? { replace } : {} })} />
        <Button label="Scan nutrition label" kind="secondary" onPress={() => router.replace({ pathname: '/label-scan', params: replace ? { replace } : {} })} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: Spacing.four, gap: Spacing.three },
});
