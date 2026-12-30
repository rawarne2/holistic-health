/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * A grouped look: a light grey page, white cards and fields on it, blue for actions and orange for a live workout.
 * `background` is the page; `backgroundElement` is a card, field or quiet button on the page;
 * `backgroundSelected` is a fill inside a card (a field in a card, a selected or pressed row).
 * Contrast notes are for text of that color on the named fill.
 */
export const Colors = {
  light: {
    text: '#000000',
    background: '#F2F3F6',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#E7E9EE',
    /** 6.1:1 on white, 5.5:1 on the page. */
    textSecondary: '#5B606B',
    separator: '#E1E4E9',
    /** Blue for the main action, links and selected state. White (onAccent) on it is 5.2:1; it is 4.7:1 on the page. */
    accent: '#0A66E8',
    onAccent: '#FFFFFF',
    /** A light tint of the accent for quieter buttons; accent text on it is 4.6:1. */
    accentSoft: '#EAF2FE',
    /** Orange for a workout that is running: Start, Resume, the workout bar and the rest timer. White on it is 5.2:1. */
    energy: '#C2410C',
    onEnergy: '#FFFFFF',
    /** Orange text on it is 4.6:1. */
    energySoft: '#FFF1E6',
    /** Errors and destructive actions; 5.6:1 on white. */
    danger: '#C62828',
  },
  dark: {
    text: '#FFFFFF',
    background: '#000000',
    backgroundElement: '#1C1C1E',
    backgroundSelected: '#2C2C2E',
    textSecondary: '#AEAEB2',
    separator: '#38383A',
    /** 5.6:1 on a card; dark navy (onAccent) on it is 6.2:1. */
    accent: '#4D94FF',
    onAccent: '#00122E',
    accentSoft: '#14284A',
    /** 8.6:1 on black; near-black (onEnergy) on it is 8.4:1. */
    energy: '#FB923C',
    onEnergy: '#1F0D00',
    energySoft: '#3A2210',
    danger: '#FF6B5E',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Corner radius of cards, fields and buttons. */
export const Radius = { card: 16, control: 12, pill: 999 } as const;

/**
 * What a tab screen adds to `insets.bottom` to clear the tab bar. Nothing on iOS: the native tabs already count the
 * bar in the insets of the screens inside them.
 */
export const BottomTabInset = Platform.select({ ios: 0, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
