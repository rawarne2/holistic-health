import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useState, type ReactNode } from 'react';

import { earlierGap } from '@/lib/earlier-logic';
import { entryBefore } from '@/lib/meals';
import { inQuietHours } from '@/lib/quiet-hours';

/** The end of the last gap asked about, so each gap is asked about once. */
const ASKED_KEY = 'earlier-asked:v1';

type Saved = { id: string; eatenAt: Date };
type EarlierContextValue = {
  /** The time to suggest for what is added, while "Anything else from earlier?" is showing. */
  suggested: Date | null;
  /** Call after a new entry is saved: asks when there is a long gap before it. Never throws. */
  offer: (saved: Saved) => Promise<void>;
  dismiss: () => void;
};

const EarlierContext = createContext<EarlierContextValue | null>(null);

/** Holds the one question asked after a long gap. Nothing logged does not mean nothing eaten: it only offers. */
export function EarlierProvider({ children }: { children: ReactNode }) {
  const [suggested, setSuggested] = useState<Date | null>(null);

  const offer = useCallback(async ({ id, eatenAt }: Saved) => {
    try {
      const [previous, askedTo] = await Promise.all([entryBefore(id, eatenAt), AsyncStorage.getItem(ASKED_KEY)]);
      const gap = earlierGap({ previous, saved: eatenAt, now: new Date(), askedTo });
      if (!gap || (await inQuietHours())) return;
      // Remembered before it shows, so closing the app does not bring it back.
      await AsyncStorage.setItem(ASKED_KEY, eatenAt.toISOString());
      setSuggested(gap.suggested);
    } catch {
      // The entry is saved; a question that could not be worked out is simply not asked.
    }
  }, []);
  const dismiss = useCallback(() => setSuggested(null), []);

  return <EarlierContext value={{ suggested, offer, dismiss }}>{children}</EarlierContext>;
}

export function useEarlier(): EarlierContextValue {
  const value = use(EarlierContext);
  if (!value) throw new Error('useEarlier must be used inside <EarlierProvider>');
  return value;
}
