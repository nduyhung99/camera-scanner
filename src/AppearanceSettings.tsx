import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import AccentPicker from './AccentPicker';
import { useAppearance, useStyles } from './AppearanceProvider';
import { maxColorNameLength, maxSavedColors } from './appearancePreferences';
import { makeTheme, normalizeAccent, radius, readableInk, space, type, type Colors } from './theme';
import { ActionButton, IconButton, useUiStyles } from './ui';

const presets = [
  ['Xanh dương', '#235AEF'], ['Xanh ngọc', '#087965'], ['Tím', '#6B43D8'], ['Hồng', '#BD3669'],
  ['Xanh da trời', '#38BDF8'], ['Xanh rừng', '#287043'], ['Cam san hô', '#A94430'], ['Xanh chanh', '#A3E635'],
] as const;

export default function AppearanceSettings({ disabled }: { disabled: boolean }) {
  const { t, colors, dark, preferences, update, saving } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [hex, setHex] = useState(preferences.customHex);
  const [name, setName] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const candidate = normalizeAccent(hex);
  const invalidHex = hex.trim().length > 0 && !candidate;
  const preview = makeTheme(preferences.theme, preferences.text, candidate ?? preferences.accent, dark).colors;
  const locked = disabled || saving;
  const savedName = name.trim();
  const savedHex = preferences.savedColors.some((entry) => entry.hex === candidate);
  const duplicate = preferences.savedColors.some((entry) => entry.name.toLowerCase() === savedName.toLowerCase());
  const canSaveColor = preferences.savedColors.length < maxSavedColors;
  const customActive = !presets.some(([, hex]) => hex === preferences.accent) &&
    !preferences.savedColors.some(({ hex }) => hex === preferences.accent);

  async function save(changes: Parameters<typeof update>[0]) {
    setSaveFailed(false);
    try {
      await update(changes);
      return true;
    } catch {
      setSaveFailed(true);
      return false;
    }
  }

  function applyColor() {
    if (!candidate || locked) return;
    Keyboard.dismiss();
    setHex(candidate);
    void save({ accent: candidate, customHex: candidate });
  }

  async function saveColor() {
    if (locked || !candidate || !savedName || duplicate || savedHex || !canSaveColor) return;
    if (await save({ savedColors: [...preferences.savedColors, { name: savedName, hex: candidate }] })) {
      setName('');
      Keyboard.dismiss();
    }
  }

  return (
    <>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>{t('Ngôn ngữ')}</Text>
        <OptionRow label={t('Ngôn ngữ')} selected={preferences.language} disabled={locked} options={[
          { value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' },
        ]} onSelect={(language) => void save({ language })} />
      </View>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>{t('Chế độ hiển thị')}</Text>
        <OptionRow label={t('Chế độ hiển thị')} vertical selected={preferences.theme} disabled={locked} options={[
          { value: 'system', label: t('Theo hệ thống'), icon: 'phone-portrait-outline' },
          { value: 'light', label: t('Sáng'), icon: 'sunny-outline' },
          { value: 'dark', label: t('Tối'), icon: 'moon-outline' },
        ]} onSelect={(theme) => void save({ theme })} />
      </View>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>{t('Màu nhấn')}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('Màu nhấn')} style={styles.options}>
          {presets.map(([label, hex]) => (
            <View key={hex} style={styles.colorCell}>
              <ColorOption name={t(label)} color={hex} selected={preferences.accent === hex}
                disabled={locked} onPress={() => void save({ accent: hex })} />
            </View>
          ))}
        </View>
        {preferences.savedColors.length ? (
          <>
            <Text accessibilityRole="header" style={styles.label}>{t('Màu đã lưu')}</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('Màu đã lưu')} style={styles.stack}>
              {preferences.savedColors.map(({ name, hex }) => (
                <View key={name} style={styles.savedRow}>
                  <ColorOption name={name} color={hex} selected={preferences.accent === hex}
                    disabled={locked} onPress={() => void save({ accent: hex })} />
                  <IconButton label={t('Xóa màu {0}', name)} icon="trash-outline" disabled={locked}
                    onPress={() => void save({ savedColors: preferences.savedColors.filter((entry) => entry.name !== name) })} />
                </View>
              ))}
            </View>
          </>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showCustom }} accessibilityLabel={t('Màu tự chọn')}
          onPress={() => setShowCustom((value) => !value)} style={styles.option}>
          <Ionicons name="color-palette-outline" color={colors.accent} size={20} />
          <Text style={styles.label}>{t('Màu tự chọn')}</Text>
          {customActive ? <View style={[styles.swatch, { backgroundColor: preferences.accent }]} /> : null}
          <Ionicons name={showCustom ? 'chevron-up' : 'chevron-down'} color={colors.accent} size={18} />
        </Pressable>
        {showCustom ? (
          <>
            <AccentPicker value={candidate ?? preferences.customHex} disabled={locked} onChange={setHex} />
            <View style={styles.options}>
              <View accessible accessibilityLabel={t('Xem trước')} style={[styles.preview, { backgroundColor: preview.accent }]}>
                <Ionicons name="color-fill-outline" color={preview.onAccent} size={17} />
                <Text style={[styles.colorLabel, { color: preview.onAccent }]}>{t('Xem trước')}</Text>
              </View>
              <TextInput accessibilityLabel={t('Màu HEX')} placeholder="#235AEF" placeholderTextColor={colors.muted}
                value={hex} onChangeText={setHex} autoCapitalize="characters" autoCorrect={false}
                maxLength={7} editable={!locked} keyboardAppearance={dark ? 'dark' : 'light'}
                returnKeyType="done" onSubmitEditing={applyColor} style={[styles.input, invalidHex && styles.invalid]} />
              <ActionButton label={t('Áp dụng màu')} primary disabled={locked || !candidate || candidate === preferences.accent}
                onPress={applyColor} />
            </View>
            {invalidHex ? <Text accessibilityRole="alert" style={styles.error}>{t('Nhập mã HEX 3 hoặc 6 ký tự.')}</Text> : null}
            {canSaveColor ? (
              <View style={styles.options}>
                <TextInput accessibilityLabel={t('Tên màu')} placeholder={t('Tên màu')} placeholderTextColor={colors.muted}
                  value={name} onChangeText={setName} editable={!locked} maxLength={maxColorNameLength}
                  keyboardAppearance={dark ? 'dark' : 'light'} style={styles.input} />
                <ActionButton label={t('Lưu màu')} disabled={locked || !candidate || !savedName || duplicate || savedHex}
                  onPress={() => void saveColor()} />
              </View>
            ) : <Text style={ui.body}>{t('Đã lưu đủ 4 màu. Xóa một màu để lưu thêm.')}</Text>}
            {duplicate ? <Text accessibilityRole="alert" style={styles.error}>{t('Tên màu đã được sử dụng.')}</Text> : null}
            {savedHex ? <Text style={ui.body}>{t('Màu này đã được lưu.')}</Text> : null}
          </>
        ) : null}
      </View>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>{t('Màu chữ')}</Text>
        <OptionRow label={t('Màu chữ')} selected={preferences.text} disabled={locked} options={[
          { value: 'auto', label: t('Tự động') }, { value: 'black', label: t('Đen') }, { value: 'white', label: t('Trắng') },
        ]} onSelect={(text) => void save({ text })} />
        <View style={styles.textPreview} accessible accessibilityLabel={t('Xem trước màu chữ')}>
          <Text style={styles.colorLabel}>{t('Tài liệu')}</Text>
          <Text style={ui.body}>{t('{0} trang', 3)}</Text>
        </View>
        <Text style={ui.body}>{t('Chọn chữ đen sẽ bật nền sáng. Chọn chữ trắng sẽ bật nền tối.')}</Text>
      </View>
      {saveFailed ? <Text accessibilityRole="alert" style={styles.error}>{t('Không lưu được tùy chọn giao diện. Hãy thử lại.')}</Text> : null}
    </>
  );
}

function OptionRow<T extends string>({ label, selected, options, onSelect, vertical, disabled }: {
  label: string;
  selected: T;
  options: readonly { value: NoInfer<T>; label: string; icon?: ComponentProps<typeof Ionicons>['name'] }[];
  onSelect: (value: T) => void;
  vertical?: boolean;
  disabled: boolean;
}) {
  const { colors } = useAppearance();
  const styles = useStyles(createStyles);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={vertical ? styles.stack : styles.options}>
      {options.map(({ value, label, icon }) => {
        const active = value === selected;
        return (
          <Pressable key={value} accessibilityRole="radio" aria-checked={active} disabled={disabled}
            onPress={() => onSelect(value)} style={({ pressed }) => [
              styles.option, !vertical && styles.cell, active && styles.selected, pressed && styles.pressed,
            ]}>
            {icon ? <Ionicons name={icon} size={20} color={active ? colors.accent : colors.muted} /> : null}
            <Text style={styles.label}>{label}</Text>
            <Ionicons name={active ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={active ? colors.accent : colors.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

function ColorOption({ name, color, selected, disabled, onPress }: {
  name: string; color: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const styles = useStyles(createStyles);
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={name} aria-checked={selected}
      disabled={disabled} onPress={onPress} style={({ pressed }) => [
        styles.option, styles.cell, selected && styles.selected, pressed && styles.pressed,
      ]}>
      <View style={[styles.swatch, { backgroundColor: color }]}>
        {selected ? <Ionicons name="checkmark" color={readableInk(color)} size={16} /> : null}
      </View>
      <Text style={styles.colorLabel}>{name}</Text>
    </Pressable>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  stack: { gap: space.sm },
  options: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  option: {
    minHeight: 48, paddingHorizontal: space.md, paddingVertical: space.sm, alignItems: 'center',
    flexDirection: 'row', gap: space.sm, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, backgroundColor: colors.field,
  },
  cell: { flexGrow: 1 },
  colorCell: { flexBasis: '46%', flexGrow: 1 },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  pressed: { opacity: 0.7 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 23, height: 23, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  preview: { paddingHorizontal: space.sm, minHeight: 44, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  textPreview: { backgroundColor: colors.field, padding: space.md, borderRadius: radius.md, gap: space.xs },
  input: {
    flexGrow: 1, flexBasis: 90, minHeight: 48, paddingHorizontal: space.md, borderWidth: 1,
    borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.field,
    color: colors.text, fontSize: type.body,
  },
  invalid: { borderColor: colors.error },
  label: { color: colors.text, fontSize: type.body, fontWeight: '700', flexShrink: 1, flexGrow: 1 },
  colorLabel: { color: colors.text, fontSize: type.caption, fontWeight: '700', flexShrink: 1 },
  error: { color: colors.error, fontSize: type.body },
});
