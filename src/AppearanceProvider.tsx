import Storage from 'expo-sqlite/kv-store';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useColorScheme } from 'react-native';

import { changeAppearance, defaultPreferences, restoreAppearance, type AppearancePreferences as Preferences } from './appearancePreferences';
import { translator } from './locale';
import { makeTheme, type Colors } from './theme';
type Appearance = ReturnType<typeof makeTheme> & {
  preferences: Preferences;
  t: ReturnType<typeof translator>;
  saving: boolean;
  update: (changes: Partial<Preferences>) => Promise<void>;
};

const key = 'camera-scanner.appearance';
const AppearanceContext = createContext<Appearance>({
  ...makeTheme(defaultPreferences.theme, defaultPreferences.text, defaultPreferences.accent),
  preferences: defaultPreferences, t: translator('vi'), saving: false, update: async () => {},
});

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const current = preferences ?? defaultPreferences;
  const systemDark = useColorScheme() === 'dark';
  const { theme, text, accent, language } = current;
  const palette = useMemo(() => makeTheme(theme, text, accent, systemDark), [theme, text, accent, systemDark]);
  const t = useMemo(() => translator(language), [language]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const stored = restoreAppearance(await Storage.getItemAsync(key));
        if (active) setPreferences(stored);
      } catch {
        if (active) setPreferences(defaultPreferences);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function update(changes: Partial<Preferences>) {
    if (pending.current) return;
    const next = changeAppearance(current, changes);
    pending.current = true;
    setSaving(true);
    try {
      await Storage.setItemAsync(key, JSON.stringify(next));
      setPreferences(next);
    } finally {
      setSaving(false);
      pending.current = false;
    }
  }

  if (!preferences) return null;
  return (
    <AppearanceContext.Provider value={{ ...palette, preferences, t, saving, update }}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  return useContext(AppearanceContext);
}

export function useStyles<T>(create: (colors: Colors) => T) {
  const { colors } = useAppearance();
  return useMemo(() => create(colors), [create, colors]);
}
