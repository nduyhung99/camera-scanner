import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { enhanceDocumentPhoto, type DocumentFilter } from './documentOutput';
import { colors } from './theme';

const filters = [
  { value: 'original', label: 'Gốc' },
  { value: 'enhanced', label: 'Tăng độ rõ' },
  { value: 'monochrome', label: 'Trắng đen' },
] as const;

export default function EnhanceScreen({
  uri,
  onCancel,
  onConfirm,
}: {
  uri: string;
  onCancel: () => void;
  onConfirm: (uri: string) => void;
}) {
  const [mode, setMode] = useState<DocumentFilter>('enhanced');
  const [images, setImages] = useState<Partial<Record<DocumentFilter, string>>>({ original: uri });
  const [failed, setFailed] = useState<DocumentFilter>();
  const selected = images[mode];
  const processing = !selected && failed !== mode;

  useEffect(() => {
    if (mode === 'original' || selected || failed === mode) return;
    let active = true;
    enhanceDocumentPhoto(uri, mode).then(
      (result) => {
        if (active) setImages((previous) => ({ ...previous, [mode]: result }));
      },
      () => {
        if (active) setFailed(mode);
      },
    );
    return () => { active = false; };
  }, [mode, uri, selected, failed]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => back.remove();
  }, [onCancel]);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Làm rõ trang</Text>
      </View>
      <View style={styles.preview}>
        <Image
          source={{ uri: selected ?? uri }}
          resizeMode="contain"
          accessibilityLabel={`Xem trước ảnh ${selected ? filters.find((filter) => filter.value === mode)?.label : 'gốc'}`}
          style={styles.image}
        />
        {processing ? <ActivityIndicator color={colors.cameraOutline} style={styles.spinner} /> : null}
      </View>
      <View style={styles.footer}>
        {failed === mode ? (
          <Text accessibilityRole="alert" style={styles.error}>Không thể áp dụng bộ lọc. Bạn có thể chọn ảnh gốc.</Text>
        ) : null}
        <View style={styles.filters}>
          {filters.map(({ value, label }) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === value, disabled: processing }}
              disabled={processing}
              onPress={() => {
                setFailed(undefined);
                setMode(value);
              }}
              style={[styles.filter, mode === value && styles.activeFilter]}
            >
              <Text style={[styles.filterText, mode === value && styles.activeText]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !selected, busy: processing }}
          disabled={!selected}
          onPress={() => { if (selected) onConfirm(selected); }}
          style={[styles.primaryButton, !selected && styles.dimmed]}
        >
          <Text style={styles.primaryText}>{processing ? 'Đang xử lý ảnh…' : 'Dùng trang này'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onCancel} style={styles.cancel}>
          <Text style={styles.filterText}>Hủy</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 24, paddingVertical: 18 },
  title: { color: colors.text, fontSize: 27, fontWeight: '800' },
  preview: { flex: 1, backgroundColor: colors.cameraBackground, padding: 12, justifyContent: 'center' },
  image: { flex: 1, width: '100%' },
  spinner: { position: 'absolute', alignSelf: 'center', padding: 8, backgroundColor: colors.cameraBackground, borderRadius: 12 },
  footer: { paddingHorizontal: 18, paddingVertical: 12, gap: 10 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 9, minHeight: 44, borderRadius: 10, backgroundColor: colors.accentSoft },
  activeFilter: { backgroundColor: colors.accent },
  filterText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  activeText: { color: colors.onAccent },
  primaryButton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent, fontSize: 16, fontWeight: '700', padding: 8 },
  dimmed: { opacity: 0.6 },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  error: { color: colors.error, fontSize: 14 },
});
