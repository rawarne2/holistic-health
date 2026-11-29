import { barcodeTypeFrom, normalizeBarcode, type BarcodeType, type Food } from '@hh/shared';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { PortionSheet } from '@/components/portion-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';
import { useTheme } from '@/hooks/use-theme';
import { findFoodByBarcode } from '@/lib/foods';

type Status =
  | { state: 'scanning' }
  | { state: 'looking'; code: string }
  | { state: 'unavailable'; code: string }
  | { state: 'invalid'; message: string };

const PROBLEMS = {
  not_digits: 'A barcode is digits only.',
  wrong_length: 'That is not a full barcode. Type every digit under the bars (8, 12, or 13).',
  bad_check_digit: 'That barcode does not add up. Check the digits and try again.',
} as const;

/** Scan a package's barcode (or type it), then log the food, or scan its label if nobody knows it. */
export default function BarcodeScanScreen() {
  const theme = useTheme();
  const { dispatch } = useTray();
  // The tray item the scanned food replaces, when you came to scan an estimate's package.
  const { replace } = useLocalSearchParams<{ replace?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState<Status>({ state: 'scanning' });
  const [found, setFound] = useState<Food | null>(null);
  // Scanners fire many times a second; only the first read of a code counts.
  const busy = useRef(false);
  // The code whose sheet you just cancelled: ignored while it stays in view (seen again within 1.5 s).
  const dismissed = useRef<{ data: string; until: number } | null>(null);
  const lastScanned = useRef<string | null>(null);
  // A lookup can finish after you leave this screen; it must not navigate then.
  const closed = useRef(false);
  useEffect(
    () => () => {
      closed.current = true;
    },
    [],
  );

  async function look(raw: string, type?: BarcodeType) {
    if (busy.current) return;
    const result = normalizeBarcode(raw, type);
    if (!result.ok) {
      setStatus({ state: 'invalid', message: PROBLEMS[result.reason] });
      return;
    }
    busy.current = true;
    setStatus({ state: 'looking', code: result.code });
    try {
      const outcome = await findFoodByBarcode(result.code);
      if (closed.current) return;
      if (outcome.status === 'found') {
        setFound(outcome.food);
      } else if (outcome.status === 'not_found') {
        router.replace({ pathname: '/label-scan', params: { barcode: result.code, ...(replace ? { replace } : {}) } });
      } else {
        setStatus({ state: 'unavailable', code: result.code });
      }
    } catch {
      if (closed.current) return;
      setStatus({ state: 'unavailable', code: result.code });
    } finally {
      busy.current = false;
    }
  }

  function onScanned(result: BarcodeScanningResult) {
    const now = Date.now();
    const skip = dismissed.current;
    if (skip && skip.data === result.data && now < skip.until) {
      skip.until = now + 1500; // still in view: keep ignoring it
      return;
    }
    lastScanned.current = result.data;
    void look(result.data, barcodeTypeFrom(result.type));
  }

  const scanning = found === null && (status.state === 'scanning' || status.state === 'invalid');

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior="padding" style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Pressable accessibilityRole="button" onPress={() => router.back()}>
              <ThemedText type="linkPrimary">Cancel</ThemedText>
            </Pressable>
            <ThemedText type="subtitle">Scan barcode</ThemedText>

            {permission?.granted ? (
              <CameraView
                style={styles.camera}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
                onBarcodeScanned={scanning ? onScanned : undefined}
              />
            ) : (
              <ThemedView type="backgroundElement" style={styles.noCamera}>
                <ThemedText themeColor="textSecondary">
                  {permission && !permission.canAskAgain
                    ? 'Camera access is off. Turn it on in Settings, or type the barcode below.'
                    : 'Allow the camera to scan barcodes, or type the barcode below.'}
                </ThemedText>
                {permission?.canAskAgain !== false ? <Button label="Allow camera" onPress={() => requestPermission()} /> : null}
              </ThemedView>
            )}

            {status.state === 'looking' ? (
              <ThemedText themeColor="textSecondary">Looking up {status.code}…</ThemedText>
            ) : null}
            {status.state === 'invalid' ? <ThemedText style={styles.error}>{status.message}</ThemedText> : null}
            {status.state === 'unavailable' ? (
              <View style={styles.block}>
                <ThemedText style={styles.error}>
                  Couldn't reach Open Food Facts to look up {status.code}. Try again, or scan the label instead.
                </ThemedText>
                {/* The code is already normalized: 8 digits there is always EAN-8 (UPC-E was expanded). */}
                <Button label="Try again" onPress={() => look(status.code, status.code.length === 8 ? 'ean8' : undefined)} />
                <Button
                  label="Scan label"
                  kind="secondary"
                  onPress={() => router.replace({ pathname: '/label-scan', params: { barcode: status.code, ...(replace ? { replace } : {}) } })}
                />
              </View>
            ) : null}

            <View style={styles.block}>
              <ThemedText type="small" themeColor="textSecondary">
                Or type the barcode
              </ThemedText>
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
                value={typed}
                onChangeText={setTyped}
                keyboardType="number-pad"
                placeholder="0 12345 67890 5"
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel="Barcode digits"
                onSubmitEditing={() => look(typed)}
              />
              <Button label="Look up" disabled={typed.trim() === '' || status.state === 'looking'} onPress={() => look(typed)} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <PortionSheet
        food={found}
        onClose={() => {
          if (lastScanned.current) dismissed.current = { data: lastScanned.current, until: Date.now() + 1500 };
          setFound(null);
          setStatus({ state: 'scanning' });
        }}
        onDone={(item) => {
          dispatch(replace ? { type: 'replace', key: replace, item } : { type: 'add', items: [item] });
          router.back();
        }}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  camera: { width: '100%', height: 260, borderRadius: Spacing.three, overflow: 'hidden' },
  noCamera: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  block: { gap: Spacing.two },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 18, letterSpacing: 1 },
  error: { color: '#D92D20' },
});
