import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { EarlierProvider, useEarlier } from '@/ctx/earlier';
import { SessionProvider, useSession } from '@/ctx/session';
import { TrayProvider, useTray } from '@/ctx/tray';
import { WorkoutProvider, useWorkout } from '@/ctx/workout';
import { removeExports } from '@/lib/export-file';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

// A link that starts the app on another screen gets the tabs below it, so its Close has somewhere to go.
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const colorScheme = useColorScheme();
  // A file of your data is still here when the app was closed on the export screen.
  useEffect(removeExports, []);
  return (
    // Gesture Handler's gestures (the day swipe) only work inside this root view.
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <TrayProvider>
              <WorkoutProvider>
                <EarlierProvider>
                  <RootNavigator />
                </EarlierProvider>
              </WorkoutProvider>
            </TrayProvider>
          </SessionProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const { session, isLoading } = useSession();
  const { dispatch } = useTray();
  const { dispatch: dispatchWorkout } = useWorkout();
  const { dismiss: dismissEarlier } = useEarlier();

  // Clear the tray, the live workout and cached data on sign-out, so the next person to sign in doesn't see them.
  useEffect(() => {
    if (!isLoading && session === null) {
      dispatch({ type: 'clear' });
      dispatchWorkout({ type: 'clear' });
      dismissEarlier();
      queryClient.clear();
    }
  }, [isLoading, session, dispatch, dispatchWorkout, dismissEarlier]);

  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync();
    }
  }, [isLoading]);

  if (isLoading) {
    return null;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={session !== null}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile" options={{ presentation: 'modal' }} />
        <Stack.Screen name="capture" options={{ presentation: 'modal' }} />
        <Stack.Screen name="food-new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="my-foods" options={{ presentation: 'modal' }} />
        <Stack.Screen name="label-scan" options={{ presentation: 'modal' }} />
        <Stack.Screen name="tray" options={{ presentation: 'modal' }} />
        <Stack.Screen name="scan-packaging" options={{ presentation: 'modal' }} />
        <Stack.Screen name="barcode-scan" options={{ presentation: 'modal' }} />
        <Stack.Screen name="workout" />
        <Stack.Screen name="add-exercise" options={{ presentation: 'modal' }} />
        <Stack.Screen name="workout-edit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="history" options={{ presentation: 'modal' }} />
        <Stack.Screen name="targets" options={{ presentation: 'modal' }} />
        <Stack.Screen name="exercise" options={{ presentation: 'modal' }} />
        <Stack.Screen name="run" options={{ presentation: 'modal' }} />
        <Stack.Screen name="run-edit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="runs" options={{ presentation: 'modal' }} />
        <Stack.Screen name="exercise-history" options={{ presentation: 'modal' }} />
        <Stack.Screen name="nutrients" options={{ presentation: 'modal' }} />
        <Stack.Screen name="weight" options={{ presentation: 'modal' }} />
        <Stack.Screen name="weekly-plan" options={{ presentation: 'modal' }} />
        <Stack.Screen name="plan-day" options={{ presentation: 'modal' }} />
        <Stack.Screen name="race-plan" options={{ presentation: 'modal' }} />
        <Stack.Screen name="race-plan-new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="ai-consent" options={{ presentation: 'modal' }} />
        <Stack.Screen name="about" options={{ presentation: 'modal' }} />
        <Stack.Screen name="export-data" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={session === null}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
