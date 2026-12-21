export type ThemeMode = 'system' | 'light' | 'dark';
export type TextMode = 'auto' | 'black' | 'white';

const lightColors = {
  background: '#F3F6FC',
  surface: '#FFFFFF',
  field: '#F4F7FD',
  text: '#16223C',
  muted: '#536582',
  border: '#E1E8F3',
  accent: '#235AEF',
  accentSoft: '#EAF0FF',
  onAccent: '#FFFFFF',
  error: '#B12843',
  cameraBackground: '#111726',
  cameraOutline: '#8AA8FF',
};

const darkColors: Colors = {
  ...lightColors,
  background: '#101622',
  surface: '#192232',
  field: '#202D41',
  text: '#F0F4FF',
  muted: '#B1BFD6',
  border: '#34435A',
  accent: '#9AB5FF',
  accentSoft: '#283C63',
  onAccent: '#101622',
  error: '#FFA4AF',
};

export type Colors = typeof lightColors;
export const defaultAccent = lightColors.accent;

export function normalizeAccent(value: string) {
  const hex = value.trim().replace(/^#/, '');
  if (/^[\da-f]{3}$/i.test(hex)) return '#' + [...hex.toUpperCase()].map((digit) => digit.repeat(2)).join('');
  return /^[\da-f]{6}$/i.test(hex) ? '#' + hex.toUpperCase() : undefined;
}

function channels(hex: string) {
  return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
}

function mix(first: string, second: string, amount: number) {
  const target = channels(second);
  return '#' + channels(first).map((value, index) =>
    Math.round(value + (target[index]! - value) * amount).toString(16).padStart(2, '0'),
  ).join('');
}

function luminance(hex: string) {
  const [red = 0, green = 0, blue = 0] = channels(hex).map((byte) => {
    const channel = byte / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function contrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function readableInk(color: string) {
  return contrast(color, '#FFFFFF') >= contrast(color, '#000000') ? '#FFFFFF' : '#000000';
}

export function makeTheme(mode: ThemeMode, textMode: TextMode, accent: string, systemDark = false) {
  const dark = mode === 'dark' || (mode === 'system' && systemDark);
  const base = dark ? darkColors : lightColors;
  const colors = { ...base };
  if (dark && textMode === 'white') {
    colors.text = '#FFFFFF';
    colors.muted = '#FFFFFF';
  } else if (!dark && textMode === 'black') {
    colors.text = '#000000';
    colors.muted = '#000000';
  }

  const target = normalizeAccent(accent) ?? defaultAccent;
  if (target !== defaultAccent) {
    const contrastTarget = dark ? '#FFFFFF' : '#000000';
    colors.accentSoft = mix(base.surface, target, dark ? 0.21 : 0.10);
    let amount = 0;
    let adjusted = target;
    const surfaces = [base.background, base.surface, base.field, colors.accentSoft];
    while (surfaces.some((surface) => contrast(adjusted, surface) < 4.5)) {
      amount = Math.min(amount + 0.05, 1);
      adjusted = mix(target, contrastTarget, amount);
    }
    colors.accent = adjusted;
    colors.onAccent = readableInk(adjusted);
  }

  return { colors, dark };
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const type = { title: 26, heading: 20, body: 15, caption: 13 } as const;
