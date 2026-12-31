import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'heading' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

/** How far a screen's title grows. It starts large: any further and it breaks inside a word ("Weekl-y plan"). */
const TITLE_SCALE = 1.8;

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  // Links default to the accent color; themeColor still wins.
  const color = theme[themeColor ?? (type === 'linkPrimary' ? 'accent' : 'text')];
  // VoiceOver can jump from title to title.
  const role = type === 'subtitle' || type === 'heading' ? 'header' : undefined;
  return (
    <Text
      accessibilityRole={role}
      maxFontSizeMultiplier={type === 'subtitle' ? TITLE_SCALE : undefined}
      style={[styles[type], { color }, style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  small: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 500,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 700,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 500,
  },
  /** A big number, such as today's calories. */
  title: {
    fontSize: 48,
    fontWeight: 700,
    lineHeight: 52,
    fontVariant: ['tabular-nums'],
  },
  /** A screen's title, sized like an iOS large title. */
  subtitle: {
    fontSize: 34,
    lineHeight: 41,
    fontWeight: 700,
  },
  /** A section heading within a screen. */
  heading: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: 600,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 16,
    fontWeight: 500,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
