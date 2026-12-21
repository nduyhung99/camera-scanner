import type { Language } from './locale';
import { defaultAccent, normalizeAccent, type TextMode, type ThemeMode } from './theme';

export type SavedColor = { name: string; hex: string };
export type AppearancePreferences = {
  language: Language;
  theme: ThemeMode;
  text: TextMode;
  accent: string;
  customHex: string;
  savedColors: SavedColor[];
};

export const maxSavedColors = 4;
export const maxColorNameLength = 24;
export const defaultPreferences: AppearancePreferences = {
  language: 'vi', theme: 'system', text: 'auto', accent: defaultAccent, customHex: defaultAccent, savedColors: [],
};

function textTheme(text: TextMode): ThemeMode | undefined {
  if (text === 'black') return 'light';
  if (text === 'white') return 'dark';
}

export function changeAppearance(current: AppearancePreferences, changes: Partial<AppearancePreferences>): AppearancePreferences {
  const next = { ...current, ...changes };
  const chosenTextTheme = changes.text ? textTheme(changes.text) : undefined;
  if (chosenTextTheme) next.theme = chosenTextTheme;
  else if (next.text !== 'auto' && textTheme(next.text) !== next.theme) next.text = 'auto';
  return next;
}

export function restoreAppearance(raw: string | null): AppearancePreferences {
  if (raw === null) return defaultPreferences;
  const value = JSON.parse(raw) as (Omit<Partial<AppearancePreferences>, 'theme'> & { theme?: ThemeMode | 'custom' }) | null;
  if (!value || typeof value !== 'object') return defaultPreferences;
  const oldCustom = value.theme === 'custom';
  const oldNormal = value.customHex === undefined && (value.theme === 'light' || value.theme === 'dark');
  const text = value.text === 'black' || value.text === 'white' ? value.text : 'auto';
  const theme = oldCustom ? (text === 'white' ? 'dark' : 'light')
    : value.theme === 'light' || value.theme === 'dark' ? value.theme : 'system';
  const accent = typeof value.accent === 'string' ? normalizeAccent(value.accent) ?? defaultAccent : defaultAccent;
  const savedColors: SavedColor[] = [];
  if (Array.isArray(value.savedColors)) {
    for (const entry of value.savedColors) {
      const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
      const hex = typeof entry?.hex === 'string' ? normalizeAccent(entry.hex) : undefined;
      if (!name || name.length > maxColorNameLength || !hex ||
        savedColors.some((saved) => saved.name.toLowerCase() === name.toLowerCase())) continue;
      savedColors.push({ name, hex });
      if (savedColors.length === maxSavedColors) break;
    }
  }
  return {
    language: value.language === 'en' ? 'en' : 'vi',
    theme, text: textTheme(text) === theme ? text : 'auto',
    accent: oldNormal ? defaultAccent : accent,
    customHex: (typeof value.customHex === 'string' ? normalizeAccent(value.customHex) : undefined) ?? accent,
    savedColors,
  };
}
