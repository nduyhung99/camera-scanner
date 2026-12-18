import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';

import { useScrollMemory } from './ScrollMemory';
import { libraryLabelKey, type DocumentFolder, type StoredDocument } from './documentLibrary';
import { useAppearance, useStyles } from './AppearanceProvider';
import { defaultLibraryFilters, unfiledFolder, type LibraryFilters } from './libraryFilters';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ChoiceDialog, ScreenHeader, useUiStyles } from './ui';

const dateOptions = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;

function searchKey(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ');
}

type DocumentRow = { kind: 'document'; document: StoredDocument; page?: number; lastInFolder?: boolean };
type FolderRow = { kind: 'folder'; folder: DocumentFolder; count: number; expanded: boolean; expansionKey: string };
type LibraryRow = DocumentRow | FolderRow;

export default function DocumentLibraryScreen({
  documents, folders, filters, folderExpansion, loading, error, onFilter, onFolderExpansion, onFolders, onRetry, onOpen, onScan,
  selected, busy, message, removedCount, refreshing, refreshError, onRefresh, onRemoved, onToggleSelection, onClearSelection, onDelete, onOcr, onFavorite,
}: {
  documents: StoredDocument[];
  folders: DocumentFolder[];
  filters: LibraryFilters;
  folderExpansion: Record<string, boolean>;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onOpen: (id: string, pageIndex?: number) => void;
  onScan: () => void;
  onFilter: (changes: Partial<LibraryFilters>) => void;
  onFolderExpansion: (keys: string[], expanded: boolean) => void;
  onFolders: () => void;
  selected: string[];
  busy: boolean;
  message?: string;
  removedCount: number;
  refreshing: boolean;
  refreshError: boolean;
  onRefresh: () => void;
  onRemoved: () => void;
  onToggleSelection: (id: string) => void;
  onClearSelection: () => void;
  onDelete: () => void;
  onOcr?: () => void;
  onFavorite: (document: StoredDocument) => void;
}) {
  const scroll = useScrollMemory<FlatList<LibraryRow>>('library');
  const { t, colors, preferences } = useAppearance();
  const formatDate = new Intl.DateTimeFormat(preferences.language === 'en' ? 'en' : 'vi-VN', dateOptions);
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const selecting = selected.length > 0;
  const selectedIds = new Set(selected);
  const [filterChoice, setFilterChoice] = useState<'folder' | 'tag'>();
  const query = searchKey(filters.search);
  const folderNames = useMemo(() => new Map(folders.map(({ id, name }) => [id, name])), [folders]);
  const tags = useMemo(() => {
    const values = new Map<string, string>();
    documents.forEach((document) => document.tags.forEach((tag) => values.set(libraryLabelKey(tag), tag)));
    return values;
  }, [documents]);
  const tagFilter = filters.tag;
  const activeFolder = filters.folder === unfiledFolder ? t('Chưa phân thư mục')
    : filters.folder ? folderNames.get(filters.folder) : undefined;
  const filterActive = Boolean(query || filters.favorites || activeFolder || tagFilter);
  const searchable = useMemo(() => documents.map((document) => ({
    document,
    title: searchKey(document.title),
    texts: document.pages.map(({ text }) => searchKey(text ?? '')),
  })), [documents]);
  const results = searchable.flatMap<{ document: StoredDocument; page?: number }>(({ document, title, texts }) => {
    if (filters.favorites && !document.favorite) return [];
    if (activeFolder && document.folderId !== (filters.folder === unfiledFolder ? null : filters.folder)) return [];
    if (tagFilter && !document.tags.some((tag) => libraryLabelKey(tag) === tagFilter)) return [];
    if (!query || title.includes(query)) return [{ document, page: undefined }];
    const index = texts.findIndex((text) => text.includes(query));
    return index >= 0 ? [{ document, page: index + 1 }] : [];
  });
  const grouped = new Map<string, DocumentRow[]>();
  const unfiled: DocumentRow[] = [];
  for (const result of results) {
    const id = result.document.folderId;
    if (id && folderNames.has(id)) {
      const children = grouped.get(id) ?? [];
      children.push({ kind: 'document', ...result });
      grouped.set(id, children);
    } else {
      unfiled.push({ kind: 'document', ...result });
    }
  }
  const visibleFolders = folders.flatMap<FolderRow>((folder) => {
    const children = grouped.get(folder.id) ?? [];
    if (filterActive && !children.length) return [];
    const expansionKey = (filterActive ? 'matches:' : 'library:') + folder.id;
    const expanded = folderExpansion[expansionKey] ?? filterActive;
    return [{ kind: 'folder', folder, expanded, expansionKey, count: children.length }];
  });
  const allExpanded = visibleFolders.every((folder) => folder.expanded);
  const rows = visibleFolders.flatMap<LibraryRow>((row) => {
    const children = grouped.get(row.folder.id) ?? [];
    return row.expanded
      ? [row, ...children.map((child, index) => ({ ...child, lastInFolder: index === children.length - 1 }))]
      : [row];
  });
  rows.push(...unfiled);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Tài liệu')} subtitle={loading || error ? undefined : t('{0} tài liệu', documents.length)} icon="folder-open-outline" />
      {message ? <Text accessibilityLiveRegion="polite" style={[ui.body, styles.notice]}>{message}</Text> : null}
      {refreshError ? <Text accessibilityRole="alert" style={[ui.body, styles.notice]}>
        {t('Không thể làm mới thư viện. Hãy kéo xuống để thử lại.')}
      </Text> : null}
      {selecting ? (
        <View style={styles.filters}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite"
            style={[ui.heading, styles.selectionCount]}>{t('Đã chọn {0} tài liệu', selected.length)}</Text>
          {onOcr ? <ActionButton label={t('Nhận dạng chữ')} icon="text-outline" disabled={busy} onPress={onOcr} /> : null}
          <ActionButton label={t('Xóa')} icon="trash-outline" disabled={busy} onPress={onDelete} />
          <ActionButton label={t('Bỏ chọn')} icon="close-outline" disabled={busy} onPress={onClearSelection} />
        </View>
      ) : null}
      {!selecting && documents.length > 0 ? (
        <View style={styles.search}>
          <Ionicons name="search-outline" size={20} color={colors.muted} />
          <TextInput
            accessibilityLabel={t('Tìm tài liệu')} placeholder={t('Tìm theo tên hoặc nội dung')} value={filters.search}
            onChangeText={(search) => onFilter({ search })} returnKeyType="search" placeholderTextColor={colors.muted} style={styles.input}
          />
        </View>
      ) : null}
      {!selecting && !loading && !error ? (
        <View style={styles.filters}>
          <ActionButton label={removedCount ? t('Thùng rác · {0}', removedCount) : t('Thùng rác')} icon="trash-outline" onPress={onRemoved} style={styles.filter} />
          <ActionButton label={t('Quản lý thư mục')} icon="folder-outline" onPress={onFolders} style={styles.filter} />
          {documents.length ? (
            <>
              <ActionButton label={activeFolder ? t('Thư mục · {0}', activeFolder) : t('Thư mục')}
                icon="folder-open-outline" primary={Boolean(activeFolder)} selected={Boolean(activeFolder)} style={styles.filter}
                onPress={() => setFilterChoice('folder')} />
              {tags.size || tagFilter ? (
                <ActionButton label={tagFilter ? t('Nhãn · {0}', tags.get(tagFilter) ?? tagFilter) : t('Nhãn')}
                  icon="pricetag-outline" primary={Boolean(tagFilter)} selected={Boolean(tagFilter)} style={styles.filter}
                  onPress={() => setFilterChoice('tag')} />
              ) : null}
              <ActionButton label={t('Yêu thích')} icon={filters.favorites ? 'star' : 'star-outline'}
                primary={filters.favorites} selected={filters.favorites} style={styles.filter}
                onPress={() => onFilter({ favorites: !filters.favorites })} />
              {filterActive && results.length ? (
                <ActionButton label={t('Xóa bộ lọc')} icon="close-outline" style={styles.filter}
                  onPress={() => onFilter(defaultLibraryFilters)} />
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}
      {!loading && !error && visibleFolders.length > 0 ? (
        <View style={styles.folderToolbar}>
          <ActionButton
            label={t(allExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả')}
            icon={allExpanded ? 'contract-outline' : 'expand-outline'}
            onPress={() => onFolderExpansion(visibleFolders.map(({ expansionKey }) => expansionKey), !allExpanded)}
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
        <FlatList {...scroll}
          data={rows} keyExtractor={(row) => row.kind === 'folder' ? 'folder:' + row.folder.id : row.document.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
            enabled={!busy} tintColor={colors.accent} colors={[colors.accent]} />}
          alwaysBounceVertical
          keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={rows.length ? styles.list : styles.center}
          ListFooterComponent={!filterActive && !documents.length && rows.length ? (
            <ActionButton label={t('Quét tài liệu')} icon="scan-outline" primary onPress={onScan} />
          ) : undefined}
          ListEmptyComponent={filterActive ? (
            <View style={styles.empty}>
              <Text style={ui.body}>{t('Không tìm thấy tài liệu phù hợp.')}</Text>
              <ActionButton label={t('Xóa bộ lọc')} onPress={() => onFilter(defaultLibraryFilters)} />
            </View>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="folder-open-outline" size={38} color={colors.accent} />
              <Text style={ui.heading}>{t('Chưa có tài liệu')}</Text>
              <ActionButton label={t('Quét tài liệu')} primary icon="scan-outline" onPress={onScan} />
            </View>
          )}
          renderItem={({ item: row, index }) => row.kind === 'folder' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(row.expanded ? 'Thu gọn thư mục {0}' : 'Mở rộng thư mục {0}', row.folder.name)}
              accessibilityState={{ expanded: row.expanded }}
              onPress={() => onFolderExpansion([row.expansionKey], !row.expanded)}
              style={({ pressed }) => [
                styles.folderRow, index > 0 && styles.rowSpacing, row.expanded && styles.folderExpanded,
                row.expanded && row.count > 0 && styles.folderWithChildren, pressed && styles.pressed,
              ]}
            >
              <View style={styles.folderIcon}>
                <Ionicons name={row.expanded ? 'folder-open-outline' : 'folder-outline'} color={colors.accent} size={22} />
              </View>
              <View style={styles.summary}>
                <Text numberOfLines={2} style={styles.title}>{row.folder.name}</Text>
                <Text style={ui.body}>
                  {row.expanded && row.count === 0 ? t('Thư mục trống') : t('{0} tài liệu', row.count)}
                </Text>
              </View>
              <Ionicons name={row.expanded ? 'chevron-down' : 'chevron-forward'} color={colors.accent} size={22} />
            </Pressable>
          ) : (
            <View style={[
              ui.card, styles.row,
              row.lastInFolder !== undefined
                ? [styles.folderDocument, row.lastInFolder && styles.lastFolderDocument]
                : index > 0 && styles.rowSpacing,
              selectedIds.has(row.document.id) && styles.selectedRow,
            ]}>
              <Pressable
                accessibilityRole={selecting ? 'checkbox' : 'button'}
                accessibilityLabel={t('{0}, {1} trang', row.document.title, row.document.pages.length)}
                accessibilityHint={selecting ? undefined : t('Nhấn giữ để chọn tài liệu.')}
                accessibilityState={selecting ? { checked: selectedIds.has(row.document.id) } : undefined}
                accessibilityActions={selecting ? undefined : [{ name: 'longpress', label: t('Chọn tài liệu') }]}
                onAccessibilityAction={({ nativeEvent }) => {
                  if (nativeEvent.actionName === 'longpress') onToggleSelection(row.document.id);
                }}
                disabled={busy}
                onLongPress={() => onToggleSelection(row.document.id)}
                onPress={() => {
                  if (selecting) onToggleSelection(row.document.id);
                  else onOpen(row.document.id, row.page ? row.page - 1 : undefined);
                }}
                style={({ pressed }) => [styles.rowContent, pressed && styles.pressed]}
              >
                {selecting ? <Ionicons name={selectedIds.has(row.document.id) ? 'checkbox' : 'square-outline'}
                  color={colors.accent} size={21} /> : null}
                <Image source={{ uri: row.document.pages[0]?.uri }} resizeMode="contain" resizeMethod="resize" style={styles.cover} />
                <View style={styles.summary}>
                  <Text numberOfLines={2} style={styles.title}>{row.document.title}</Text>
                  <Text style={ui.body}>{t('{0} trang', row.document.pages.length)} · {formatDate.format(row.document.updatedAt)}</Text>
                  {row.document.tags.length ? <Text numberOfLines={1} style={styles.match}>{row.document.tags.join(' · ')}</Text> : null}
                  {row.page ? <Text style={styles.match}>{t('Khớp nội dung trang {0}', row.page)}</Text> : null}
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: row.document.favorite }}
                accessibilityLabel={t(row.document.favorite ? 'Bỏ yêu thích: {0}' : 'Đánh dấu yêu thích: {0}', row.document.title)}
                disabled={busy} onPress={() => onFavorite(row.document)}
                style={({ pressed }) => [styles.favorite, pressed && styles.pressed]}>
                <Ionicons name={row.document.favorite ? 'star' : 'star-outline'} size={21}
                  color={row.document.favorite ? colors.accent : colors.muted} />
              </Pressable>
            </View>
          )}
        />
      )}
      {filterChoice === 'folder' ? (
        <ChoiceDialog title={t('Lọc theo thư mục')} onCancel={() => setFilterChoice(undefined)} choices={[
          { key: 'all', label: t('Tất cả thư mục'), icon: 'albums-outline', onPress: () => { onFilter({ folder: null }); setFilterChoice(undefined); } },
          { key: unfiledFolder, label: t('Chưa phân thư mục'), icon: 'document-outline',
            onPress: () => { onFilter({ folder: unfiledFolder }); setFilterChoice(undefined); } },
          ...folders.map(({ id, name }) => ({ key: id, label: name, icon: 'folder-outline' as const,
            onPress: () => { onFilter({ folder: id }); setFilterChoice(undefined); } })),
        ]} />
      ) : filterChoice === 'tag' ? (
        <ChoiceDialog title={t('Lọc theo nhãn')} onCancel={() => setFilterChoice(undefined)} choices={[
          { key: 'all', label: t('Tất cả nhãn'), icon: 'pricetags-outline',
            onPress: () => { onFilter({ tag: null }); setFilterChoice(undefined); } },
          ...Array.from(tags, ([key, label]) => ({ key: 'tag-' + key, label, icon: 'pricetag-outline' as const,
            onPress: () => { onFilter({ tag: key }); setFilterChoice(undefined); } })),
        ]} />
      ) : null}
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
  filters: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm },
  filter: { minHeight: 44 },
  folderToolbar: { alignItems: 'flex-end', paddingHorizontal: space.lg, paddingTop: space.sm },
  list: { padding: space.lg },
  rowSpacing: { marginTop: space.md },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: space.md, padding: space.xl },
  empty: { alignItems: 'center', gap: space.lg },
  notice: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  selectionCount: { width: '100%' },
  selectedRow: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  rowContent: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  favorite: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  folderRow: {
    flexDirection: 'row', alignItems: 'center', minHeight: 66, padding: space.md, gap: space.md,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
  },
  folderExpanded: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  folderWithChildren: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0 },
  folderIcon: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.accentSoft, borderRadius: radius.sm,
  },
  folderDocument: {
    borderColor: colors.accent, borderTopColor: colors.border, borderBottomWidth: 0,
    borderRadius: 0, paddingLeft: space.xl,
  },
  lastFolderDocument: { borderBottomWidth: 1, borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md },
  cover: { width: 54, height: 70, borderRadius: radius.sm, backgroundColor: colors.field },
  summary: { flex: 1 },
  title: { fontWeight: '800', color: colors.text, fontSize: type.body },
  match: { color: colors.accent, fontSize: type.caption },
  pressed: { opacity: 0.65 },
});
