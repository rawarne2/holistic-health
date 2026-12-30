import { jest } from '@jest/globals';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';

/**
 * Draws a component with react-dom in jsdom, for tests of what it does rather than how it looks. Only what the
 * components under test use of React Native, the shared components and the router is stood in for, below.
 * Import this before the component.
 */

// React Native's test setup has its own `window`, so jsdom's document is put into it, before react-dom looks for one.
const { JSDOM } = require('jsdom') as { JSDOM: new (html: string) => { window: Window & typeof globalThis } };
const { document: page, HTMLIFrameElement: iframe } = new JSDOM('<body></body>').window;
Object.assign(globalThis, { document: page, HTMLIFrameElement: iframe });
const { createRoot } = require('react-dom/client') as typeof import('react-dom/client');

type AppStateName = 'active' | 'background' | 'inactive';
/** Whether the screen is focused, and who wants to hear about it and about the app coming back. */
const mockPhone = {
  focused: true,
  focusListeners: new Set<() => void>(),
  appListeners: new Set<(state: AppStateName) => void>(),
  announced: [] as string[],
};

jest.mock('react-native', () => {
  const plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    View: plain,
    ScrollView: plain,
    KeyboardAvoidingView: plain,
    Pressable: ({ children, onPress, accessibilityLabel }: { children?: ReactNode; onPress?: () => void; accessibilityLabel?: string }) => (
      <button aria-label={accessibilityLabel} onClick={onPress}>
        {children}
      </button>
    ),
    TextInput: ({ value, onChangeText, accessibilityLabel }: { value: string; onChangeText: (text: string) => void; accessibilityLabel: string }) => (
      <input aria-label={accessibilityLabel} value={value} onChange={(event) => onChangeText(event.target.value)} />
    ),
    Platform: { select: (by: Record<string, unknown>) => by.ios ?? by.default, OS: 'ios' },
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
    useColorScheme: () => 'light',
    useWindowDimensions: () => ({ width: 393, height: 852, scale: 3, fontScale: 1 }),
    AppState: {
      currentState: 'active',
      addEventListener: (_: 'change', listener: (state: AppStateName) => void) => {
        mockPhone.appListeners.add(listener);
        return { remove: () => mockPhone.appListeners.delete(listener) };
      },
    },
    AccessibilityInfo: { announceForAccessibilityWithOptions: (said: string) => mockPhone.announced.push(said) },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => {
  const { useEffect, useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  const subscribe = (listener: () => void) => {
    mockPhone.focusListeners.add(listener);
    return () => mockPhone.focusListeners.delete(listener);
  };
  const useIsFocused = () => useSyncExternalStore(subscribe, () => mockPhone.focused);
  return {
    router: { navigate: jest.fn(), push: jest.fn() },
    useIsFocused,
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void | (() => void)) => {
      const focused = useIsFocused();
      useEffect(() => (focused ? effect() : undefined), [focused, effect]);
    },
  };
});
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
// Its stylesheet is for the web build, and jest cannot read it.
jest.mock('@/global.css', () => ({}));
jest.mock('@/components/themed-text', () => ({ ThemedText: ({ children }: { children?: ReactNode }) => <p>{children}</p> }));
jest.mock('@/components/themed-view', () => ({ ThemedView: ({ children }: { children?: ReactNode }) => <div>{children}</div> }));
type MockButton = { label: string; onPress: () => void; disabled?: boolean; selected?: boolean };
jest.mock('@/components/button', () => ({
  Button: ({ label, onPress, disabled }: MockButton) => <button aria-label={label} disabled={disabled} onClick={onPress} />,
}));
jest.mock('@/components/icon-button', () => ({
  IconButton: ({ label, onPress, disabled, selected }: MockButton) => (
    <button aria-label={label} aria-pressed={selected} disabled={disabled} onClick={onPress} />
  ),
}));

export type Screen = Awaited<ReturnType<typeof render>>;

export async function render(element: ReactNode, { client, focused = true }: { client: QueryClient; focused?: boolean }) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(mockPhone, { focused, announced: [] });
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  /** Does something, then lets queries, saves and effects settle. */
  const settle = async (work: () => void) => {
    await act(async () => work());
    for (let i = 0; i < 5; i++) await act(async () => void (await jest.advanceTimersByTimeAsync(1)));
  };
  await settle(() => root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>));
  return {
    announced: mockPhone.announced,
    /** Goes to another tab or opens a screen on top (false), or comes back (true). */
    focus: (to: boolean) =>
      settle(() => {
        mockPhone.focused = to;
        mockPhone.focusListeners.forEach((listener) => listener());
      }),
    appState: (state: AppStateName) => settle(() => mockPhone.appListeners.forEach((listener) => listener(state))),
    press: (target: HTMLButtonElement) => settle(() => target.click()),
    /** Replaces what is in a text field. */
    type: (label: string, typed: string) =>
      settle(() => {
        const input = field(label);
        if (!input) throw new Error(`No field "${label}" on screen: ${text()}`);
        // Set past React, which otherwise takes the change for its own.
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, typed);
        input.dispatchEvent(new (input.ownerDocument.defaultView!.Event)('input', { bubbles: true }));
      }),
    wait: async (ms: number) => {
      await act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
    },
    close: async () => {
      await act(async () => root.unmount());
      client.clear();
      document.body.innerHTML = '';
    },
  };
}

/** The words on screen, button labels left out. */
export const text = (): string => document.body.textContent ?? '';

/** The text field with this label, or null when it is not on screen. */
export const field = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);

export function button(label: string): HTMLButtonElement {
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!found) throw new Error(`No button "${label}" on screen: ${text()}`);
  return found;
}
