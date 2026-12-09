import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  documentFilterPreviews,
  enhanceDocumentPhoto,
  type DocumentFilter,
  type FilterPreviews,
} from './documentOutput';
import { colors } from './theme';

const filterLabels: Record<DocumentFilter, string> = {
  original: 'Gốc',
  enhanced: 'Tăng độ rõ',
  boosted: 'Tăng cường',
  bright: 'Làm sáng',
  paper: 'Khử bóng',
  grayscale: 'Thang xám',
  monochrome: 'Trắng đen',
};
const filters = Object.keys(filterLabels) as DocumentFilter[];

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
  const [previews, setPreviews] = useState<FilterPreviews>();
  const [images, setImages] = useState<FilterPreviews>({ original: uri });
  const [failed, setFailed] = useState<DocumentFilter>();
  const requests = useRef<Partial<Record<DocumentFilter, Promise<string>>>>({});
  const selected = images[mode];
  const processing = !selected && failed !== mode;
  const preview = selected ?? (mode === 'original' ? undefined : previews?.[mode]);

  useEffect(() => {
    let active = true;
    documentFilterPreviews(uri).then(
      (result) => { if (active) setPreviews(result); },
      () => { if (active) setPreviews({}); },
    );
    return () => { active = false; };
  }, [uri]);

  useEffect(() => {
    if (mode === 'original' || selected || failed === mode) return;
    let active = true;
    const request = requests.current[mode] ?? enhanceDocumentPhoto(uri, mode);
    requests.current[mode] = request;
    request.then(
      (result) => {
        if (active) setImages((previous) => ({ ...previous, [mode]: result }));
      },
      () => {
        if (requests.current[mode] === request) delete requests.current[mode];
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
          source={{ uri: preview ?? uri }}
          resizeMode="contain"
          accessibilityLabel={`Xem trước ảnh ${preview ? filterLabels[mode] : filterLabels.original}`}
          style={styles.image}
        />
        {processing ? <ActivityIndicator color={colors.cameraOutline} style={styles.spinner} /> : null}
      </View>
      <View style={styles.footer}>
        <ScrollView
          horizontal
          style={styles.strip}
          contentContainerStyle={styles.filters}
          showsHorizontalScrollIndicator={false}
        >
          {filters.map((filter) => {
            const active = mode === filter;
            const thumbnail = previews?.[filter] ?? images[filter];
            return (
              <Pressable
                key={filter}
                accessibilityRole="button"
                accessibilityLabel={filterLabels[filter]}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setFailed(undefined);
                  setMode(filter);
                }}
                style={({ pressed }) => [styles.filter, active && styles.activeFilter, pressed && styles.dimmed]}
              >
                <View style={styles.thumbnail}>
                  {thumbnail ? (
                    <Image source={{ uri: thumbnail }} resizeMode="contain" resizeMethod="resize" style={styles.image} />
                  ) : !previews ? (
                    <ActivityIndicator color={colors.accent} size="small" />
                  ) : null}
                </View>
                <Text style={[styles.filterText, active && styles.activeText]}>{filterLabels[filter]}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {failed === mode ? (
          <Text accessibilityRole="alert" style={styles.error}>Không áp dụng được bộ lọc. Chạm lại để thử hoặc chọn ảnh gốc.</Text>
        ) : null}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={onCancel} style={styles.cancel}>
            <Text style={styles.cancelText}>Hủy</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !selected, busy: processing }}
            disabled={!selected}
            onPress={() => { if (selected) onConfirm(selected); }}
            style={[styles.primaryButton, !selected && styles.dimmed]}
          >
            <Text style={styles.primaryText}>{processing ? 'Đang xử lý ảnh…' : 'Dùng trang này'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 24, paddingVertical: 15 },
  title: { color: colors.text, fontSize: 27, fontWeight: '800' },
  preview: { flex: 1, backgroundColor: colors.cameraBackground, padding: 12, justifyContent: 'center' },
  image: { flex: 1, width: '100%' },
  spinner: {
    position: 'absolute', alignSelf: 'center', padding: 8,
    backgroundColor: colors.cameraBackground, borderRadius: 12,
  },
  footer: { paddingVertical: 12, gap: 10 },
  strip: { flexGrow: 0 },
  filters: { paddingHorizontal: 16, gap: 8 },
  filter: {
    width: 94, padding: 4, borderRadius: 12, borderWidth: 2, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  activeFilter: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  thumbnail: {
    height: 62, justifyContent: 'center', alignItems: 'center', borderRadius: 6,
    overflow: 'hidden', backgroundColor: colors.cameraBackground,
  },
  filterText: { textAlign: 'center', color: colors.muted, fontWeight: '600', fontSize: 12, paddingVertical: 5 },
  activeText: { color: colors.accent, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  primaryButton: {
    flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, backgroundColor: colors.accent,
  },
  primaryText: { color: colors.onAccent, fontSize: 16, fontWeight: '700', padding: 8, textAlign: 'center' },
  dimmed: { opacity: 0.6 },
  cancel: {
    minWidth: 70, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.accentSoft,
  },
  cancelText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  error: { color: colors.error, fontSize: 14, marginHorizontal: 16 },
});
