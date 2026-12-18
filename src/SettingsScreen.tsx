import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useScrollMemory, type ScrollViewRef } from './ScrollMemory';
import { useAppearance, useStyles } from './AppearanceProvider';
import CameraSettingsScreen from './CameraSettingsScreen';
import DriveSettings from './DriveSettings';
import { normalizeAccent, radius, space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

const swatches = [
  { name: 'Xanh dương', color: '#235AEF' },
  { name: 'Xanh lá', color: '#16815F' },
  { name: 'Tím', color: '#7849CE' },
  { name: 'Cam', color: '#D36B20' },
  { name: 'Đỏ', color: '#BD3958' },
] as const;

export type BackupAction = 'export' | 'import';
export type BackupNotice = { message: string; error?: boolean };

export default function SettingsScreen({ backupAction, backupNotice, onBackup, busy, runExclusive, onLibraryChanged }: {
  backupAction?: BackupAction;
  backupNotice?: BackupNotice;
  onBackup: (action: BackupAction) => void;
  busy: boolean;
  runExclusive: (operation: () => Promise<void>) => Promise<void>;
  onLibraryChanged: () => void;
}) {
  const scroll = useScrollMemory<ScrollViewRef>('settings');
  const { t, colors, dark, preferences, update, saving } = useAppearance();
  const ui = useUiStyles();
  const styles = useStyles(createStyles);
  const [hex, setHex] = useState(preferences.accent);
  const [invalidHex, setInvalidHex] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  async function save(changes: Parameters<typeof update>[0]) {
    setSaveFailed(false);
    try {
      await update(changes);
    } catch {
      setSaveFailed(true);
    }
  }

  function chooseColor(value: string) {
    const color = normalizeAccent(value);
    if (!color) {
      setInvalidHex(true);
      return;
    }
    setInvalidHex(false);
    setHex(color);
    void save({ accent: color });
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Cài đặt')} icon="settings-outline" />
      <ScrollView {...scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {Platform.OS === 'android' || Platform.OS === 'ios' ? (
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.heading}>{t('Sao lưu và khôi phục')}</Text>
            <Text style={ui.body}>{t('Lưu tài liệu và thư mục vào một tệp .camscan để chuyển sang thiết bị khác. Khi khôi phục, tài liệu được thêm vào thư viện dưới dạng bản sao.')}</Text>
            <ActionButton label={t('Tạo bản sao lưu')} icon="archive-outline" primary
              busy={backupAction === 'export'} disabled={busy} onPress={() => onBackup('export')} />
            <ActionButton label={t('Khôi phục từ tệp')} icon="download-outline"
              busy={backupAction === 'import'} disabled={busy} onPress={() => onBackup('import')} />
            {backupNotice ? (
              <Text accessibilityRole={backupNotice.error ? 'alert' : undefined} accessibilityLiveRegion="polite"
                style={backupNotice.error ? styles.error : ui.body}>{backupNotice.message}</Text>
            ) : null}
          </View>
        ) : null}
        {Platform.OS === 'android' ? (
          <DriveSettings disabled={busy} runExclusive={runExclusive} onLibraryChanged={onLibraryChanged} />
        ) : null}
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>{t('Ngôn ngữ')}</Text>
          <OptionRow selected={preferences.language} options={[
            { value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' },
          ]} onSelect={(language) => void save({ language })} />
        </View>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>{t('Giao diện')}</Text>
          <OptionRow selected={preferences.theme} options={[
            { value: 'light', label: t('Sáng') }, { value: 'dark', label: t('Tối') },
            { value: 'custom', label: t('Màu tùy chọn') },
          ]} onSelect={(theme) => void save({ theme })} />
          {preferences.theme === 'custom' ? (
            <>
              <Text style={styles.label}>{t('Màu nhấn')}</Text>
              <View accessibilityRole="radiogroup" style={styles.options}>
                {swatches.map(({ name, color }) => {
                  const selected = preferences.accent === color;
                  return (
                    <Pressable key={color} accessibilityRole="radio" aria-checked={selected} accessibilityLabel={t(name)}
                      disabled={saving} onPress={() => chooseColor(color)}
                      style={[styles.swatch, selected && styles.selected, { backgroundColor: color }]}>
                      {selected ? <Ionicons name="checkmark-circle" color="#FFFFFF" size={21} /> : null}
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.options}>
                <TextInput accessibilityLabel={t('Màu HEX')} placeholder="#235AEF" placeholderTextColor={colors.muted}
                  value={hex} onChangeText={(value) => { setHex(value); setInvalidHex(false); }}
                  autoCapitalize="characters" autoCorrect={false} maxLength={7} editable={!saving}
                  keyboardAppearance={dark ? 'dark' : 'light'} style={styles.hex} />
                <ActionButton label={t('Áp dụng màu')} disabled={saving} onPress={() => chooseColor(hex)} />
              </View>
              {invalidHex ? <Text accessibilityRole="alert" style={styles.error}>{t('Nhập mã màu HEX gồm 6 ký tự.')}</Text> : null}
            </>
          ) : null}
        </View>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>{t('Màu chữ')}</Text>
          <OptionRow selected={preferences.text} options={[
            { value: 'auto', label: t('Tự động') }, { value: 'black', label: t('Đen') },
            { value: 'white', label: t('Trắng') },
          ]} onSelect={(text) => void save({ text })} />
          <Text style={ui.body}>{t('Nền tự điều chỉnh để màu chữ dễ đọc.')}</Text>
        </View>
        {saveFailed ? <Text accessibilityRole="alert" style={styles.error}>{t('Không lưu được tùy chọn giao diện. Hãy thử lại.')}</Text> : null}
        {Platform.OS === 'android' ? <CameraSettingsScreen /> : null}
      </ScrollView>
    </View>
  );
}

function OptionRow<T extends string>({ selected, options, onSelect }: {
  selected: T;
  options: readonly { value: NoInfer<T>; label: string }[];
  onSelect: (value: T) => void;
}) {
  const { colors, saving } = useAppearance();
  const styles = useStyles(createStyles);
  return (
    <View accessibilityRole="radiogroup" style={styles.options}>
      {options.map(({ value, label }) => {
        const active = value === selected;
        return (
          <Pressable key={value} accessibilityRole="radio" aria-checked={active} disabled={saving}
            onPress={() => onSelect(value)} style={[styles.option, active && styles.selected]}>
            <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={17} color={colors.accent} />
            <Text style={styles.label}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.md },
  options: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  option: {
    minHeight: 44, paddingHorizontal: space.md, paddingVertical: space.sm, alignItems: 'center', flexDirection: 'row',
    gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
  },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  swatch: {
    width: 44, height: 44, borderWidth: 2, borderColor: colors.border, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center',
  },
  hex: {
    flexGrow: 1, flexBasis: 110, minHeight: 48, padding: space.md, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, backgroundColor: colors.field, color: colors.text, fontSize: type.body,
  },
  label: { color: colors.text, fontSize: type.body, fontWeight: '700' },
  error: { color: colors.error, fontSize: type.body },
});
