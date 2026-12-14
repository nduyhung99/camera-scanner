import Storage from 'expo-sqlite/kv-store';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { translator, type Language } from './locale';
import { defaultAccent, makeTheme, normalizeAccent, type Colors, type TextMode, type ThemeMode } from './theme';

type Preferences = { language: Language; theme: ThemeMode; text: TextMode; accent: string };
type Appearance = ReturnType<typeof makeTheme> & {
  preferences: Preferences;
  t: ReturnType<typeof translator>;
  saving: boolean;
  update: (changes: Partial<Preferences>) => Promise<void>;
};

const key = 'camera-scanner.appearance';
const defaults: Preferences = { language: 'vi', theme: 'light', text: 'auto', accent: defaultAccent };
const AppearanceContext = createContext<Appearance>({
  ...makeTheme(defaults.theme, defaults.text, defaults.accent),
  preferences: defaults, t: translator('vi'), saving: false, update: async () => {},
});

function readPreferences(raw: string | null): Preferences {
  if (raw === null) return defaults;
  const value: Partial<Preferences> | null = JSON.parse(raw);
  if (!value || typeof value !== 'object') return defaults;
  const theme = value.theme === 'dark' || value.theme === 'custom' ? value.theme : 'light';
  const text = value.text === 'black' || value.text === 'white' ? value.text : 'auto';
  return {
    language: value.language === 'en' ? 'en' : 'vi',
    theme,
    text: (theme === 'light' && text === 'white') || (theme === 'dark' && text === 'black') ? 'auto' : text,
    accent: typeof value.accent === 'string' ? normalizeAccent(value.accent) ?? defaultAccent : defaultAccent,
  };
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const current = preferences ?? defaults;
  const { theme, text, accent, language } = current;
  const palette = useMemo(() => makeTheme(theme, text, accent), [theme, text, accent]);
  const t = useMemo(() => translator(language), [language]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const stored = readPreferences(await Storage.getItemAsync(key));
        if (active) setPreferences(stored);
      } catch {
        if (active) setPreferences(defaults);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function update(changes: Partial<Preferences>) {
    if (pending.current) return;
    const next = { ...current, ...changes };
    if (changes.text && next.theme !== 'custom') {
      if (next.text === 'black') next.theme = 'light';
      if (next.text === 'white') next.theme = 'dark';
    }
    if ((next.theme === 'light' && next.text === 'white') || (next.theme === 'dark' && next.text === 'black')) {
      next.text = 'auto';
    }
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
