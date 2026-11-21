import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/** Scan packaging: the barcode (coming in slice 4) or the nutrition label. */
export default function ScanPackagingScreen() {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}>
          <ThemedText type="linkPrimary">Close</ThemedText>
        </Pressable>
        <ThemedText type="subtitle">Scan packaging</ThemedText>
        <Button label="Scan barcode" kind="secondary" disabled onPress={() => {}} />
        <ThemedText type="small" themeColor="textSecondary">
          Barcode scanning is coming soon.
        </ThemedText>
        <Button label="Scan nutrition label" onPress={() => router.replace('/label-scan')} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: Spacing.four, gap: Spacing.three },
});
