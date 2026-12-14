import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  documentFilterPreviews,
  enhanceDocumentPhoto,
  type DocumentFilter,
  type FilterPreviews,
} from './documentOutput';
import type { Message } from './locale';
import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

const filterLabels: Record<DocumentFilter, Message> = {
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
  initialMode = 'enhanced',
  onCancel,
  onConfirm,
}: {
  uri: string;
  initialMode?: DocumentFilter;
  onCancel: () => void;
  onConfirm: (uri: string) => void;
}) {
  const { t, colors } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [mode, setMode] = useState<DocumentFilter>(initialMode);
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
      <ScreenHeader title={t('Làm rõ trang')} icon="sparkles-outline" />
      <View style={styles.preview}>
        <Image
          source={{ uri: preview ?? uri }}
          resizeMode="contain"
          accessibilityLabel={t('Xem trước ảnh {0}', t(preview ? filterLabels[mode] : filterLabels.original))}
          style={styles.image}
        />
        {processing ? <ActivityIndicator color={colors.cameraOutline} style={styles.spinner} /> : null}
      </View>
      <View style={[ui.footer, styles.footer]}>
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
                accessibilityLabel={t(filterLabels[filter])}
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
                <Text style={[styles.filterText, active && styles.activeText]}>{t(filterLabels[filter])}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {failed === mode ? (
          <Text accessibilityRole="alert" style={styles.error}>{t('Không áp dụng được bộ lọc. Chạm lại để thử hoặc chọn ảnh gốc.')}</Text>
        ) : null}
        <View style={styles.actions}>
          <ActionButton label={t('Hủy')} onPress={onCancel} />
          <ActionButton primary icon="checkmark" style={styles.confirm}
            label={processing ? t('Đang xử lý ảnh…') : t('Dùng trang này')}
            disabled={!selected} busy={processing} onPress={() => { if (selected) onConfirm(selected); }} />
        </View>
      </View>
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  preview: { flex: 1, backgroundColor: colors.cameraBackground, padding: 12, justifyContent: 'center' },
  image: { flex: 1, width: '100%' },
  spinner: {
    position: 'absolute', alignSelf: 'center', padding: 8,
    backgroundColor: colors.cameraBackground, borderRadius: 12,
  },
  footer: { paddingHorizontal: 0 },
  strip: { flexGrow: 0 },
  filters: { paddingHorizontal: space.lg, gap: space.sm },
  filter: {
    width: 94, padding: space.xs, borderRadius: radius.md, borderWidth: 2, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  activeFilter: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  thumbnail: {
    height: 62, justifyContent: 'center', alignItems: 'center', borderRadius: 6,
    overflow: 'hidden', backgroundColor: colors.cameraBackground,
  },
  filterText: { textAlign: 'center', color: colors.muted, fontWeight: '600', fontSize: 12, paddingVertical: 5 },
  activeText: { color: colors.accent, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg },
  confirm: { flex: 1 },
  dimmed: { opacity: 0.6 },
  error: { color: colors.error, fontSize: 14, marginHorizontal: 16 },
});
