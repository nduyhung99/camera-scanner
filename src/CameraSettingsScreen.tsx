import Ionicons from '@expo/vector-icons/Ionicons';
import { requireNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space, type } from './theme';
import { ActionButton, ScreenHeader, ui } from './ui';

type CameraSettings = {
  getLiveCameraAutoCapture(): Promise<boolean>;
  setLiveCameraAutoCapture(enabled: boolean): Promise<void>;
};

const nativeSettings = () => requireNativeModule<CameraSettings>('CameraDocumentScanner');
const modes = [
  { enabled: false, label: 'Tự chụp', description: 'Bấm nút Chụp khi bạn sẵn sàng.' },
  { enabled: true, label: 'Chụp tự động', description: 'Camera chụp khi thấy đủ bốn góc và tài liệu giữ ổn định.' },
];

export default function CameraSettingsScreen() {
  const [autoCapture, setAutoCapture] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const enabled = await nativeSettings().getLiveCameraAutoCapture();
        if (active) setAutoCapture(enabled);
      } catch {
        if (active) setError('Không đọc được cài đặt camera.');
      }
    }
    void load();
    return () => { active = false; };
  }, [loadAttempt]);

  async function save(enabled: boolean) {
    if (saving || autoCapture === undefined || autoCapture === enabled) return;
    setSaving(true);
    setError(undefined);
    try {
      await nativeSettings().setLiveCameraAutoCapture(enabled);
      setAutoCapture(enabled);
    } catch {
      setError('Không lưu được cài đặt. Hãy thử lại.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Cài đặt" icon="settings-outline" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>Camera tùy chỉnh</Text>
          <Text style={ui.body}>Chế độ mặc định khi mở camera</Text>
          {autoCapture === undefined ? (
            error ? <ActionButton label="Thử lại" onPress={() => {
              setError(undefined);
              setLoadAttempt((attempt) => attempt + 1);
            }} /> : <ActivityIndicator accessibilityLabel="Đang đọc cài đặt" color={colors.accent} />
          ) : (
            <View accessibilityRole="radiogroup" style={styles.modes}>
              {modes.map(({ enabled, label, description }) => {
                const selected = autoCapture === enabled;
                return (
                  <Pressable key={label} accessibilityRole="radio" aria-checked={selected} accessibilityState={{ disabled: saving }}
                    accessibilityLabel={label} accessibilityHint={description} disabled={saving}
                    onPress={() => void save(enabled)} style={[styles.mode, selected && styles.selected]}>
                    <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} color={colors.accent} size={22} />
                    <View style={styles.modeText}>
                      <Text style={styles.label}>{label}</Text>
                      <Text style={ui.body}>{description}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </View>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>Google ML Kit</Text>
          <Text style={ui.body}>Đổi chế độ tự động hoặc tự chụp ngay trong màn quét của Google.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.md },
  modes: { gap: space.sm },
  mode: {
    padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    flexDirection: 'row', gap: space.md, alignItems: 'center',
  },
  selected: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  modeText: { flex: 1, gap: space.xs },
  label: { color: colors.text, fontWeight: '700', fontSize: type.body },
  error: { color: colors.error, fontSize: type.body },
});
