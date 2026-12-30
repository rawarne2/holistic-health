import { useEffect, useRef } from 'react';
import type { TextInputInstance } from 'react-native';

/** Long enough for iOS to place the tap's cursor, too short to notice. */
const AFTER_TAP_MS = 50;

/**
 * Selects a field's whole text when it is tapped, so typing replaces it. Use it with `selectTextOnFocus`, which on
 * iOS works only some of the time: React Native skips it when the field already has the keyboard by the time the tap
 * is handled, and then a digit joins the number ("1" becomes "12").
 */
export function useSelectOnFocus(text: string) {
  const ref = useRef<TextInputInstance>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** For when you type or leave the field: what is there now is yours. */
  const cancel = () => clearTimeout(timer.current);
  function select() {
    cancel();
    timer.current = setTimeout(() => ref.current?.setSelection(0, text.length), AFTER_TAP_MS);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  return { ref, select, cancel };
}
