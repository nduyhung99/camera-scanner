import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import variants from '../assets/launcher/colors.json';
import AppMark from './AppMark';
import { useAppearance, useStyles } from './AppearanceProvider';
import type { Message } from './locale';
import { radius, readableInk, space, type Colors } from './theme';
import { useUiStyles } from './ui';

const names: Record<string, Message> = {
  Blue: 'Xanh dương', Teal: 'Xanh ngọc', Violet: 'Tím', Rose: 'Hồng',
  Sky: 'Xanh da trời', Forest: 'Xanh rừng', Coral: 'Cam san hô', Lime: 'Xanh chanh',
};

const rows = variants.filter((_, index) => index % 2 === 0)
  .map((_, index) => variants.slice(index * 2, index * 2 + 2));

const native = requireOptionalNativeModule<{
  getLauncherIcon(): Promise<string | null>;
  setLauncherIcon(id: string): Promise<void>;
}>(Platform.OS === 'ios' ? 'CameraDocumentText' : 'CameraDocumentScanner');
const hasLauncherIcons = typeof native?.getLauncherIcon === 'function'
  && typeof native?.setLauncherIcon === 'function';

export default function LauncherIconSettings({ disabled }: { disabled: boolean }) {
  const { colors, t } = useAppearance();
  const ui = useUiStyles();
  const styles = useStyles(createStyles);
  const [selected, setSelected] = useState<string | null | undefined>(
    hasLauncherIcons ? undefined : null,
  );
  const [failed, setFailed] = useState(false);
  const [updating, setUpdating] = useState<string>();
  const pending = useRef(false);

  useEffect(() => {
    if (!native || !hasLauncherIcons) return;
    let active = true;
    void native.getLauncherIcon().then((id) => {
      if (active) setSelected(id);
    }, () => {
      if (active) setSelected(null);
    });
    return () => { active = false; };
  }, []);

  async function select(id: string) {
    if (!native || pending.current || disabled || id === selected) return;
    pending.current = true;
    setUpdating(id);
    setFailed(false);
    try {
      await native.setLauncherIcon(id);
      setSelected(id);
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setUpdating(undefined);
    }
  }

  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.heading}>{t('Biểu tượng ứng dụng')}</Text>
      {selected === undefined ? (
        <ActivityIndicator color={colors.accent} />
      ) : selected === null ? (
        <Text style={ui.body}>{t('Thiết bị hiện chưa hỗ trợ đổi biểu tượng ứng dụng.')}</Text>
      ) : (
        <>
          <Text style={ui.body}>{t('Chọn màu biểu tượng trên màn hình chính.')}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={t('Biểu tượng ứng dụng')} style={styles.options}>
            {rows.map((row) => (
              <View key={row[0]!.id} style={styles.row}>
                {row.map(({ id, color }) => (
                  <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(names[id]!)}
                    aria-checked={selected === id} disabled={disabled || !!updating}
                    onPress={() => void select(id)} style={[styles.option, selected === id && styles.selected]}>
                    <AppMark size={52} color={color} ink={readableInk(color)} />
                    <Text style={styles.label}>{t(names[id]!)}</Text>
                    {updating === id ? <ActivityIndicator color={colors.accent} style={styles.status} /> : selected === id
                      ? <Ionicons name="checkmark-circle" size={18} color={colors.accent} style={styles.status} /> : null}
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        </>
      )}
      {failed ? <Text accessibilityRole="alert" style={styles.error}>{t('Không đổi được biểu tượng. Hãy thử lại.')}</Text> : null}
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  options: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  option: {
    flex: 1, minWidth: 0, alignItems: 'center', gap: space.xs,
    padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.field, justifyContent: 'center',
  },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  label: { textAlign: 'center', fontWeight: '700', color: colors.text },
  status: { position: 'absolute', top: space.xs, right: space.xs },
  error: { color: colors.error },
});
