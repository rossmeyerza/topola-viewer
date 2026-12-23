import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type ColorSchemePreference = 'system' | 'light' | 'dark';
export type ResolvedColorScheme = 'light' | 'dark';

const STORAGE_KEY = 'color-scheme';

function readStoredPreference(): ColorSchemePreference {
  if (typeof window === 'undefined') {
    return 'system';
  }
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') {
      return val;
    }
  } catch {
    // Ignore storage access errors.
  }
  return 'system';
}

function readSystemScheme(): ResolvedColorScheme {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyMetaColorScheme(pref: ColorSchemePreference) {
  if (typeof document === 'undefined') {
    return;
  }
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', pref === 'system' ? 'light dark' : pref);
  }
}

interface ColorSchemeContextValue {
  preference: ColorSchemePreference;
  systemScheme: ResolvedColorScheme;
  resolved: ResolvedColorScheme;
  setPreference: (pref: ColorSchemePreference) => void;
  toggle: () => void;
}

const ColorSchemeContext = createContext<ColorSchemeContextValue>({
  preference: 'system',
  systemScheme: 'light',
  resolved: 'light',
  setPreference: () => undefined,
  toggle: () => undefined,
});

/**
 * Manages the 3-state color scheme preference (`system` | `light` | `dark`)
 * synchronized with `localStorage`, `<meta name="color-scheme">`, and other tabs.
 */
export function ColorSchemeProvider({children}: {children: ReactNode}) {
  const [preference, setPreferenceState] =
    useState<ColorSchemePreference>(readStoredPreference);
  const [systemScheme, setSystemScheme] =
    useState<ResolvedColorScheme>(readSystemScheme);

  const resolved: ResolvedColorScheme =
    preference === 'system' ? systemScheme : preference;

  const setPreference = useCallback((next: ColorSchemePreference) => {
    setPreferenceState(next);
    applyMetaColorScheme(next);
    try {
      if (next === 'system') {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage access errors; meta tag is already updated.
    }
  }, []);

  const toggle = useCallback(() => {
    const currentSystem = readSystemScheme();
    const target: ResolvedColorScheme = resolved === 'dark' ? 'light' : 'dark';
    // Only remove stored override when the user actively toggles back to match the OS.
    setPreference(target === currentSystem ? 'system' : target);
  }, [resolved, setPreference]);

  useEffect(() => {
    applyMetaColorScheme(preference);
  }, [preference]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      // Never delete a stored override when the OS preference changes.
      setSystemScheme(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) {
        return;
      }
      const next =
        e.newValue === 'light' || e.newValue === 'dark'
          ? e.newValue
          : 'system';
      setPreferenceState(next);
      applyMetaColorScheme(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(
    () => ({preference, systemScheme, resolved, setPreference, toggle}),
    [preference, systemScheme, resolved, setPreference, toggle],
  );

  return (
    <ColorSchemeContext.Provider value={value}>
      {children}
    </ColorSchemeContext.Provider>
  );
}

export function useColorScheme(): ColorSchemeContextValue {
  return useContext(ColorSchemeContext);
}
