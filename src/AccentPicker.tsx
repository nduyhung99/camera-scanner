import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppearance } from './AppearanceProvider';
import { radius, space } from './theme';

type Hsv = { hue: number; saturation: number; value: number };
const hueStops = ['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000'] as const;
const left = { x: 0, y: 0.5 };
const right = { x: 1, y: 0.5 };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

function toHsv(color: string): Hsv {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16) / 255);
  const value = Math.max(r, g, b);
  const delta = value - Math.min(r, g, b);
  const sector = !delta ? 0 : value === r ? (g - b) / delta
    : value === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  return { hue: ((sector + 6) % 6) / 6, saturation: value ? delta / value : 0, value };
}

function toHex({ hue, saturation, value }: Hsv) {
  const component = (index: number) => {
    const phase = (index + hue * 6) % 6;
    const channel = value - value * saturation * Math.max(0, Math.min(phase, 4 - phase, 1));
    return Math.round(channel * 255).toString(16).padStart(2, '0');
  };
  return ('#' + component(5) + component(3) + component(1)).toUpperCase();
}

function PickerTrack({ label, tall, disabled, onPick, children }: {
  label: string;
  tall?: boolean;
  disabled: boolean;
  onPick: (x: number, y: number) => void;
  children: ReactNode;
}) {
  const { t, colors } = useAppearance();
  const bounds = useRef({ width: 0, height: 0 });
  const start = useRef({ x: 0, y: 0 });

  function pick(x: number, y: number) {
    const { width, height } = bounds.current;
    if (width && height) onPick(clamp(x / width), clamp(y / height));
  }

  return (
    <View accessible accessibilityLabel={label}
      accessibilityHint={t('Kéo để chọn màu hoặc nhập mã HEX.')}
      onLayout={({ nativeEvent: { layout } }) => { bounds.current = layout; }}
      style={[styles.track, tall && styles.tall, { borderColor: colors.border }]}
      accessibilityState={{ disabled }}
      onStartShouldSetResponder={() => !disabled}
      onResponderGrant={({ nativeEvent: event }) => {
        start.current = { x: event.pageX - event.locationX, y: event.pageY - event.locationY };
        pick(event.locationX, event.locationY);
      }}
      onResponderMove={({ nativeEvent: event }) => pick(event.pageX - start.current.x, event.pageY - start.current.y)}
      onResponderTerminationRequest={() => false}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>{children}</View>
    </View>
  );
}

export default function AccentPicker({ value, disabled, onChange }: {
  value: string; disabled: boolean; onChange: (color: string) => void;
}) {
  const { t } = useAppearance();
  // Retain the selected hue even at pure black or white, where the HEX value contains no hue information.
  const [selection, setSelection] = useState(() => ({ value, hsv: toHsv(value) }));
  const hsv = selection.value === value ? selection.hsv : toHsv(value);
  const hue = toHex({ hue: hsv.hue, saturation: 1, value: 1 });

  function select(next: Hsv) {
    const hex = toHex(next);
    setSelection({ value: hex, hsv: next });
    onChange(hex);
  }

  return (
    <View style={styles.picker}>
      <PickerTrack tall label={t('Độ bão hòa và độ sáng')} disabled={disabled}
        onPick={(x, y) => select({ ...hsv, saturation: x, value: 1 - y })}>
        <LinearGradient colors={['#FFFFFF', hue]} start={left} end={right} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['#00000000', '#000000']} style={StyleSheet.absoluteFill} />
        <View style={[styles.thumb, { left: `${hsv.saturation * 100}%`, top: `${(1 - hsv.value) * 100}%`, backgroundColor: value }]} />
      </PickerTrack>
      <PickerTrack label={t('Dải màu')} disabled={disabled} onPick={(x) => select({ ...hsv, hue: x })}>
        <LinearGradient colors={hueStops} start={left} end={right} style={StyleSheet.absoluteFill} />
        <View style={[styles.thumb, { left: `${hsv.hue * 100}%`, top: '50%', backgroundColor: hue }]} />
      </PickerTrack>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: space.sm },
  track: { height: 44, borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
  tall: { height: 120 },
  thumb: {
    position: 'absolute', width: 19, height: 19, marginLeft: -9.5, marginTop: -9.5,
    borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 10, elevation: 3,
    shadowColor: '#000000', shadowOpacity: 0.75, shadowRadius: 2,
  },
});
