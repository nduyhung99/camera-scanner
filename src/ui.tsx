import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';

type Icon = ComponentProps<typeof Ionicons>['name'];

export function ActionButton({
  label, onPress, icon, primary = false, disabled = false, busy = false, selected, style,
}: {
  label: string;
  onPress: () => void;
  icon?: Icon;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppearance();
  const styles = useStyles(createStyles);
  const tint = primary ? colors.onAccent : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy, selected }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, primary && styles.primary, style,
        (pressed || disabled || busy) && styles.dimmed]}
    >
      {busy ? <ActivityIndicator color={tint} /> : icon ? <Ionicons name={icon} size={18} color={tint} /> : null}
      <Text style={[styles.buttonLabel, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ label, icon, onPress, disabled = false, selected }: {
  label: string; icon: Icon; onPress: () => void; disabled?: boolean; selected?: boolean;
}) {
  const { colors } = useAppearance();
  const styles = useStyles(createStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.iconButton, selected && styles.tabSelected, (pressed || disabled) && styles.dimmed]}>
      <Ionicons name={icon} size={21} color={selected ? colors.accent : colors.muted} />
    </Pressable>
  );
}

export function ChoiceDialog({ title, description, choices, onCancel }: {
  title: string;
  description?: string;
  choices: { key?: string; label: string; icon: Icon; onPress: () => void }[];
  onCancel: () => void;
}) {
  const { t } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.dialogOverlay}>
        <View accessibilityViewIsModal style={[ui.card, styles.dialog]}>
          <ScrollView contentContainerStyle={styles.dialogContent} bounces={false}>
            <Text accessibilityRole="header" style={ui.heading}>{title}</Text>
            {description ? <Text style={ui.body}>{description}</Text> : null}
            {choices.map(({ key, label, icon, onPress }) => (
              <ActionButton key={key ?? label} label={label} icon={icon} onPress={onPress} />
            ))}
            <ActionButton label={t('Hủy')} onPress={onCancel} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function ScreenHeader({ title, subtitle, onBack, icon }: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  icon?: Icon;
}) {
  const { t, colors } = useAppearance();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Quay lại')} onPress={onBack} hitSlop={4}
          style={({ pressed }) => [styles.headerBadge, pressed && styles.dimmed]}>
          <Ionicons name="arrow-back" size={23} color={colors.accent} />
        </Pressable>
      ) : icon ? (
        <View style={styles.headerBadge}><Ionicons name={icon} size={23} color={colors.accent} /></View>
      ) : null}
      <View style={styles.headings}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

const tabs = [
  { value: 'scan', label: 'Quét', icon: 'scan-outline' },
  { value: 'library', label: 'Tài liệu', icon: 'folder-open-outline' },
  { value: 'settings', label: 'Cài đặt', icon: 'settings-outline' },
  { value: 'info', label: 'Thông tin', icon: 'information-circle-outline' },
] as const;

export type AppTab = (typeof tabs)[number]['value'];

export function AppTabs({ active, onChange, disabled = false }: {
  active: AppTab;
  onChange: (tab: AppTab) => void;
  disabled?: boolean;
}) {
  const { colors, t } = useAppearance();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map(({ value, label, icon }) => {
        const selected = value === active;
        const color = selected ? colors.accent : colors.muted;
        return (
          <Pressable key={value} accessibilityRole="tab" disabled={disabled}
            accessibilityState={{ selected, disabled }} onPress={() => onChange(value)} style={styles.tab}>
            <View style={[styles.tabIcon, selected && styles.tabSelected]}>
              <Ionicons name={icon} size={21} color={color} />
            </View>
            <Text style={[styles.tabLabel, { color }]}>{t(label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createUiStyles = (colors: Colors) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1,
    borderColor: colors.border, padding: space.lg, gap: space.md,
  },
  heading: { color: colors.text, fontSize: type.heading, fontWeight: '800' },
  body: { color: colors.muted, fontSize: type.body, lineHeight: 22 },
  footer: {
    paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm,
    backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border,
  },
});

const createStyles = (colors: Colors) => StyleSheet.create({
  dialogOverlay: {
    flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.lg,
    backgroundColor: '#11172680',
  },
  dialog: { width: '100%', maxWidth: 380, maxHeight: '100%' },
  dialogContent: { gap: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  headerBadge: {
    width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.accentSoft,
    justifyContent: 'center', alignItems: 'center',
  },
  headings: { flex: 1, gap: 2 },
  title: { fontSize: type.title, color: colors.text, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: type.caption, lineHeight: 19 },
  button: {
    minHeight: 48, borderRadius: radius.md, backgroundColor: colors.accentSoft,
    paddingVertical: space.sm, paddingHorizontal: space.md, gap: space.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
  },
  primary: { backgroundColor: colors.accent },
  buttonLabel: { fontSize: type.body, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  iconButton: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.62 },
  tabs: { flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  tab: { flex: 1, minHeight: 54, padding: space.xs, justifyContent: 'center', alignItems: 'center', gap: 2 },
  tabIcon: { borderRadius: radius.md, minWidth: 56, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  tabSelected: { backgroundColor: colors.accentSoft },
  tabLabel: { fontSize: type.caption, fontWeight: '700' },
});

export function useUiStyles() {
  return useStyles(createUiStyles);
}
