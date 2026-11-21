import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyTray, trayReducer, type TrayAction, type TrayState } from '@hh/shared';
import { createContext, use, useCallback, useEffect, useReducer, useRef, type ReactNode } from 'react';

const STORAGE_KEY = 'tray:v1';

type TrayContextValue = { tray: TrayState; dispatch: (action: TrayAction) => void };

const TrayContext = createContext<TrayContextValue | null>(null);

let nextKey = 0;
/** A local id for a new tray item. */
export const newTrayKey = () => `${Date.now().toString(36)}-${(nextKey++).toString(36)}`;

/** A light check that stored JSON looks like a tray before restoring it. */
function looksLikeTray(value: unknown): value is TrayState {
  return typeof value === 'object' && value !== null && Array.isArray((value as { items?: unknown }).items);
}

/** Holds the meal tray and keeps it on the phone, so it survives closing the app. */
export function TrayProvider({ children }: { children: ReactNode }) {
  const [tray, baseDispatch] = useReducer(trayReducer, emptyTray);
  const restored = useRef(false);
  // A clear that arrives before the saved tray is read (signed out at launch) must win over it.
  const clearedEarly = useRef(false);
  // The tray as of the last render, so a late restore can see items added in the meantime.
  const latest = useRef(tray);

  const dispatch = useCallback((action: TrayAction) => {
    if (action.type === 'clear' && !restored.current) clearedEarly.current = true;
    baseDispatch(action);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (clearedEarly.current || latest.current.items.length > 0) {
          // From here on, changes are saved by the effect below, even while these writes run.
          restored.current = true;
          if (clearedEarly.current) return AsyncStorage.removeItem(STORAGE_KEY);
          // Items added before the saved tray was read win over it; keep them on the phone instead.
          return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current));
        }
        if (!saved) return;
        const parsed: unknown = JSON.parse(saved);
        if (looksLikeTray(parsed)) baseDispatch({ type: 'restore', state: { ...emptyTray, ...parsed } });
      })
      .catch(() => {})
      .finally(() => {
        restored.current = true;
      });
  }, []);

  useEffect(() => {
    latest.current = tray;
    if (!restored.current) return; // don't overwrite the saved tray before it is read
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tray)).catch(() => {});
  }, [tray]);

  return <TrayContext value={{ tray, dispatch }}>{children}</TrayContext>;
}

export function useTray(): TrayContextValue {
  const value = use(TrayContext);
  if (!value) throw new Error('useTray must be used inside <TrayProvider>');
  return value;
}
