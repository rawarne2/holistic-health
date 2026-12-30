import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { useSession } from '@/ctx/session';
import { aiConsentQuery } from '@/lib/ai-consent';
import { firstEntryAt } from '@/lib/first-entry';
import {
  GETTING_STARTED_KEY,
  hasPlannedSession,
  isFinished,
  isNewAccount,
  startSteps,
  type StartStep,
} from '@/lib/getting-started-logic';
import { planQuery } from '@/lib/plan';
import { inQuietHours } from '@/lib/quiet-hours';
import { targetsQuery } from '@/lib/targets';

/** By account, so the next person to sign in on this phone still gets theirs. */
const awayKey = (userId: string) => `getting-started-away:v1:${userId}`;

type GettingStarted = {
  /** What to show: none for anyone who is not new, has put it away, or has done it all. Null until that is known. */
  steps: StartStep[] | null;
  /** Not now: puts it away for good on this phone. */
  putAway: () => void;
};

/** What "Getting started" on Today shows on `today`, "YYYY-MM-DD". For an older account nothing is looked up. */
export function useGettingStarted(today: string, enabled: boolean): GettingStarted {
  const queryClient = useQueryClient();
  const user = useSession().session?.user;
  const userId = user?.id ?? '';
  const isNew = enabled && isNewAccount(user?.created_at, today);

  const away = useQuery({
    queryKey: ['getting-started-away', userId],
    queryFn: async () => (await AsyncStorage.getItem(awayKey(userId))) !== null,
    enabled: isNew,
  });
  const possible = isNew && away.data === false;
  const state = useQuery({
    queryKey: [...GETTING_STARTED_KEY, userId, today],
    queryFn: async () => {
      const [firstEntry, quiet] = await Promise.all([firstEntryAt(), inQuietHours()]);
      return { firstEntry, quiet };
    },
    enabled: possible,
  });
  const targets = useQuery({ ...targetsQuery, enabled: possible });
  const plan = useQuery({ ...planQuery, enabled: possible });
  const consent = useQuery({ ...aiConsentQuery, enabled: possible });

  const putAway = useCallback(() => {
    queryClient.setQueryData(['getting-started-away', userId], true);
    // Not kept: it shows again the next time the app opens, and can be put away then.
    void AsyncStorage.setItem(awayKey(userId), 'yes').catch(() => {});
  }, [queryClient, userId]);

  const known = state.data && targets.data && plan.data && consent.data !== undefined;
  const steps = known
    ? startSteps({
        today,
        ...state.data,
        targetsSet: targets.data.length > 0,
        planSet: hasPlannedSession(plan.data),
        aiOn: consent.data !== null,
      })
    : [];
  // Done is done: removing the targets later does not bring it back.
  const finished = possible && isFinished(steps);
  useEffect(() => {
    if (finished) putAway();
  }, [finished, putAway]);

  // What cannot be told is not shown.
  const failed = [away, state, targets, plan, consent].some((query) => query.isError);
  if (!isNew || away.data || finished) return { steps: [], putAway };
  if (!known) return { steps: failed ? [] : null, putAway };
  return { steps, putAway };
}
