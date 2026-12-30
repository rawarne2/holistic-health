import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useState, type ReactNode } from 'react';

import { dayKey } from '@/lib/day';
import { earlierGap } from '@/lib/earlier-logic';
import { entryBefore } from '@/lib/meals';
import { inQuietHours } from '@/lib/quiet-hours';

/** The end of the last gap asked about, so each gap is asked about once. */
const ASKED_KEY = 'earlier-asked:v1';

type Saved = { id: string; eatenAt: Date };
type EarlierContextValue = {
  /** The time to suggest for what is added, while "Anything else from earlier?" is showing. */
  suggested: Date | null;
  /** The local day it was asked on, "YYYY-MM-DD": the next day it is no longer worth asking. */
  askedOn: string | null;
  /** Call after a new entry is saved: asks when there is a long gap before it. Never throws. */
  offer: (saved: Saved) => Promise<void>;
  /** Call when the quiet hours after an eating concern may have started: puts the question away if they have. */
  checkQuiet: () => Promise<void>;
  dismiss: () => void;
};

const EarlierContext = createContext<EarlierContextValue | null>(null);

/** Holds the one question asked after a long gap. Nothing logged does not mean nothing eaten: it only offers. */
export function EarlierProvider({ children }: { children: ReactNode }) {
  const [asking, setAsking] = useState<{ suggested: Date; askedOn: string } | null>(null);

  const offer = useCallback(async ({ id, eatenAt }: Saved) => {
    try {
      const [previous, askedTo] = await Promise.all([entryBefore(id, eatenAt), AsyncStorage.getItem(ASKED_KEY)]);
      const gap = earlierGap({ previous, saved: eatenAt, now: new Date(), askedTo });
      if (!gap || (await inQuietHours())) return;
      // Remembered before it shows, so closing the app does not bring it back.
      await AsyncStorage.setItem(ASKED_KEY, eatenAt.toISOString());
      setAsking({ suggested: gap.suggested, askedOn: dayKey(new Date()) });
    } catch {
      // The entry is saved; a question that could not be worked out is simply not asked.
    }
  }, []);
  const dismiss = useCallback(() => setAsking(null), []);
  const checkQuiet = useCallback(async () => {
    // When it cannot be told, stay quiet.
    if (await inQuietHours().catch(() => true)) setAsking(null);
  }, []);

  const { suggested = null, askedOn = null } = asking ?? {};
  return <EarlierContext value={{ suggested, askedOn, offer, checkQuiet, dismiss }}>{children}</EarlierContext>;
}

export function useEarlier(): EarlierContextValue {
  const value = use(EarlierContext);
  if (!value) throw new Error('useEarlier must be used inside <EarlierProvider>');
  return value;
}
