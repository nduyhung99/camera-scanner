import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { StoredDocument } from './documentLibrary';
import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

const dateOptions = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;

function searchKey(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ');
}

export default function DocumentLibraryScreen({ documents, loading, error, onRetry, onOpen, onScan }: {
  documents: StoredDocument[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onOpen: (id: string, pageIndex?: number) => void;
  onScan: () => void;
}) {
  const { t, colors, preferences } = useAppearance();
  const formatDate = new Intl.DateTimeFormat(preferences.language === 'en' ? 'en' : 'vi-VN', dateOptions);
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [search, setSearch] = useState('');
  const query = searchKey(search);
  const searchable = useMemo(() => documents.map((document) => ({
    document,
    title: searchKey(document.title),
    texts: document.pages.map(({ text }) => searchKey(text ?? '')),
  })), [documents]);
  const results = searchable.flatMap<{ document: StoredDocument; page?: number }>(({ document, title, texts }) => {
    if (!query || title.includes(query)) return [{ document, page: undefined }];
    const index = texts.findIndex((text) => text.includes(query));
    return index >= 0 ? [{ document, page: index + 1 }] : [];
  });

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Tài liệu')} subtitle={loading || error ? undefined : t('{0} tài liệu', documents.length)} icon="folder-open-outline" />
      {documents.length > 0 ? (
        <View style={styles.search}>
          <Ionicons name="search-outline" size={20} color={colors.muted} />
          <TextInput
            accessibilityLabel={t('Tìm tài liệu')} placeholder={t('Tìm theo tên hoặc nội dung')} value={search}
            onChangeText={setSearch} returnKeyType="search" placeholderTextColor={colors.muted} style={styles.input}
          />
        </View>
      ) : null}
      {loading ? (
        <ActivityIndicator accessibilityLabel={t('Đang tải tài liệu')} color={colors.accent} style={styles.center} />
      ) : error ? (
        <View style={styles.center}>
          <Text accessibilityRole="alert" style={ui.body}>{t('Không thể mở thư viện tài liệu.')}</Text>
          <ActionButton label={t('Thử lại')} icon="refresh-outline" onPress={onRetry} />
        </View>
      ) : (
        <FlatList
          data={results} keyExtractor={({ document }) => document.id} keyboardShouldPersistTaps="handled"
          style={styles.screen} contentContainerStyle={results.length ? styles.list : styles.center}
          ListEmptyComponent={query ? (
            <Text style={ui.body}>{t('Không tìm thấy tài liệu phù hợp.')}</Text>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="folder-open-outline" size={38} color={colors.accent} />
              <Text style={ui.heading}>{t('Chưa có tài liệu')}</Text>
              <ActionButton label={t('Quét tài liệu')} primary icon="scan-outline" onPress={onScan} />
            </View>
          )}
          renderItem={({ item: { document: item, page } }) => (
            <Pressable
              accessibilityRole="button" accessibilityLabel={t('{0}, {1} trang', item.title, item.pages.length)}
              onPress={() => onOpen(item.id, page ? page - 1 : undefined)}
              style={({ pressed }) => [ui.card, styles.row, pressed && styles.pressed]}
            >
              <Image source={{ uri: item.pages[0]?.uri }} resizeMode="contain" resizeMethod="resize" style={styles.cover} />
              <View style={styles.summary}>
                <Text numberOfLines={2} style={styles.title}>{item.title}</Text>
                <Text style={ui.body}>{t('{0} trang', item.pages.length)} · {formatDate.format(item.updatedAt)}</Text>
                {page ? <Text style={styles.match}>{t('Khớp nội dung trang {0}', page)}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg,
    paddingHorizontal: space.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md,
  },
  input: { flex: 1, minHeight: 48, fontSize: type.body, color: colors.text },
  list: { padding: space.lg, gap: space.md },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: space.md, padding: space.xl },
  empty: { alignItems: 'center', gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center' },
  cover: { width: 54, height: 70, borderRadius: radius.sm, backgroundColor: colors.field },
  summary: { flex: 1 },
  title: { fontWeight: '800', color: colors.text, fontSize: type.body },
  match: { color: colors.accent, fontSize: type.caption },
  pressed: { opacity: 0.65 },
});
