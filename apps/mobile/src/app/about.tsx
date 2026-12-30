import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { CREDITS } from '@/lib/credits';

/** The privacy and terms pages are served by the same site as the API. */
const SITE = process.env.EXPO_PUBLIC_API_URL!;

/** The app's version, its privacy policy and terms, and credit for the data it uses. */
export default function AboutScreen() {
  const [failed, setFailed] = useState<string | null>(null);
  const version = Constants.expoConfig?.version;

  function open(url: string) {
    setFailed(null);
    Linking.openURL(url).catch(() => setFailed(url));
  }

  const link = (label: string, url: string) => (
    <Pressable key={url} accessibilityRole="link" accessibilityLabel={label} accessibilityHint="Opens in your browser" onPress={() => open(url)} style={styles.link}>
      <ThemedText type="linkPrimary">{label}</ThemedText>
    </Pressable>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle" accessibilityRole="header">
            About
          </ThemedText>
          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="heading">Holistic Health</ThemedText>
            {version ? <ThemedText themeColor="textSecondary">Version {version}</ThemedText> : null}
            <ThemedText>For adults 18 and over. It isn&apos;t medical advice: talk to a doctor about your health.</ThemedText>
            {link('Privacy policy', `${SITE}/privacy`)}
            {link('Terms of use', `${SITE}/terms`)}
          </ThemedView>
          {failed ? <ThemedText themeColor="danger">Could not open {failed}</ThemedText> : null}

          <ThemedText type="heading" accessibilityRole="header">
            Where the data comes from
          </ThemedText>
          {CREDITS.map(({ title, text, links, notice }) => (
            <ThemedView key={title} type="backgroundElement" style={styles.card}>
              <ThemedText type="smallBold" accessibilityRole="header">
                {title}
              </ThemedText>
              <ThemedText>{text}</ThemedText>
              {links.map(({ label, url }) => link(label, url))}
              {notice ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {notice}
                </ThemedText>
              ) : null}
            </ThemedView>
          ))}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
