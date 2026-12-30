import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/** Scan packaging: the barcode first, or the nutrition label. With `replace`, the scanned food takes that tray item's place. */
export default function ScanPackagingScreen() {
  const { replace } = useLocalSearchParams<{ replace?: string }>();
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <SheetHeader onClose={() => router.back()} />
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Scan packaging</ThemedText>
          <Button label="Scan barcode" icon="barcode.viewfinder" onPress={() => router.replace({ pathname: '/barcode-scan', params: replace ? { replace } : {} })} />
          <Button label="Scan nutrition label" icon="doc.text.viewfinder" kind="secondary" onPress={() => router.replace({ pathname: '/label-scan', params: replace ? { replace } : {} })} />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
});
