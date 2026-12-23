import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';

import AppMark from './AppMark';
import { useAppearance, useStyles } from './AppearanceProvider';
import type { Message } from './locale';
import { normalizeAccent, radius, readableInk, space, type, type Colors } from './theme';
import { ActionButton, useUiStyles } from './ui';

const native = requireOptionalNativeModule<{
  canPinLauncherShortcut(): Promise<boolean>;
  pinLauncherShortcut(hex: string): Promise<'requested' | 'updated'>;
}>('CameraDocumentScanner');
const hasShortcutApi = typeof native?.canPinLauncherShortcut === 'function'
  && typeof native?.pinLauncherShortcut === 'function';

const results = {
  requested: 'Hãy xác nhận ghim trong hộp thoại của Android.',
  updated: 'Đã cập nhật màu lối tắt.',
} satisfies Record<string, Message>;

export default function LauncherShortcutSettings({ disabled }: { disabled: boolean }) {
  const { colors, preferences, t } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [supported, setSupported] = useState<boolean | undefined>(hasShortcutApi ? undefined : false);
  const [hex, setHex] = useState<string>();
  const [notice, setNotice] = useState<Message>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const value = hex ?? preferences.accent;
  const candidate = normalizeAccent(value);
  const preview = candidate ?? preferences.accent;

  useEffect(() => {
    if (!native || !hasShortcutApi) return;
    let active = true;
    void native.canPinLauncherShortcut().then((available) => {
      if (active) setSupported(available);
    }, () => {
      if (active) setSupported(false);
    });
    return () => { active = false; };
  }, []);

  async function pin() {
    if (!native || !candidate || !supported || disabled || pending.current) return;
    pending.current = true;
    Keyboard.dismiss();
    setBusy(true);
    setNotice(undefined);
    try {
      setNotice(results[await native.pinLauncherShortcut(candidate)]);
    } catch {
      setNotice('Không lưu được lối tắt. Hãy thử lại.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.heading}>{t('Lối tắt màu tùy chọn')}</Text>
      {supported === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : !supported ? (
        <Text style={ui.body}>{t('Màn hình chính trên thiết bị này chưa hỗ trợ ghim lối tắt.')}</Text>
      ) : (
        <>
          <Text style={ui.body}>{t('Ghim thêm lối tắt mở Camera Scanner với màu HEX của bạn.')}</Text>
          <View style={styles.preview}>
            <AppMark size={52} color={preview} ink={readableInk(preview)} />
            <TextInput
              accessibilityLabel={t('Màu HEX của lối tắt')}
              value={value}
              onChangeText={(text) => { setHex(text); setNotice(undefined); }}
              editable={!disabled && !busy}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={7}
              style={styles.input}
            />
          </View>
          {value.trim() && !candidate ? (
            <Text style={styles.error}>{t('Nhập mã HEX 3 hoặc 6 ký tự.')}</Text>
          ) : null}
          <ActionButton label={t('Ghim hoặc cập nhật lối tắt')} icon="add-circle-outline"
            disabled={disabled || !candidate} busy={busy} onPress={() => void pin()} />
          {notice ? (
            <Text accessibilityRole="alert" style={notice === 'Không lưu được lối tắt. Hãy thử lại.' ? styles.error : ui.body}>
              {t(notice)}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  input: {
    flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: space.md,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.field, color: colors.text, fontSize: type.body,
  },
  error: { color: colors.error },
});
