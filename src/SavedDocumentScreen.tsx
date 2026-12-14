import { Alert, FlatList, Image, StyleSheet, Text, View } from 'react-native';

import type { StoredDocument } from './documentLibrary';
import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

export default function SavedDocumentScreen({
  document, folderName, busy, message, failedAppend, onBack, onAdd, onExport, onRename, onEditPage, onMovePage,
  onRemovePage, onDelete, onSettings, onOcr, onOrganize, onToggleFavorite,
}: {
  document: StoredDocument;
  folderName?: string;
  busy: boolean;
  message?: string;
  failedAppend?: { retry: () => void; discard: () => void };
  onBack: () => void;
  onAdd: () => void;
  onExport: () => void;
  onRename: () => void;
  onOrganize: () => void;
  onToggleFavorite: () => void;
  onEditPage?: (page: StoredDocument['pages'][number]) => void;
  onMovePage: (name: string, direction: -1 | 1) => void;
  onRemovePage: (name: string) => void;
  onDelete: () => void;
  onSettings?: () => void;
  onOcr?: () => void;
}) {
  const { t } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const count = document.pages.length;

  function confirmDelete() {
    Alert.alert(t('Xóa tài liệu?'), t('Tài liệu “{0}” và {1} trang sẽ bị xóa khỏi thư viện.', document.title, count), [
      { text: t('Hủy'), style: 'cancel' },
      { text: t('Xóa tài liệu'), style: 'destructive', onPress: onDelete },
    ]);
  }

  function confirmRemove(name: string, number: number) {
    Alert.alert(t('Xóa trang {0}?', number), t('Trang này sẽ bị xóa khỏi tài liệu.'), [
      { text: t('Hủy'), style: 'cancel' },
      { text: t('Xóa trang'), style: 'destructive', onPress: () => onRemovePage(name) },
    ]);
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={document.title} subtitle={t('{0} trang', count)} onBack={onBack} />
      <FlatList
        data={document.pages} keyExtractor={(item) => item.name} style={styles.screen}
        contentContainerStyle={styles.list}
        ListHeaderComponent={(
          <View style={styles.header}>
            {folderName || document.tags.length ? (
              <View>
                {folderName ? <Text style={ui.body}>{t('Thư mục · {0}', folderName)}</Text> : null}
                {document.tags.length ? <Text style={ui.body}>{t('Nhãn · {0}', document.tags.join(', '))}</Text> : null}
              </View>
            ) : null}
            <View style={styles.row}>
              {onOcr ? <ActionButton label={t('Nhận dạng chữ')} icon="text-outline" onPress={onOcr} disabled={busy} style={styles.cell} /> : null}
              <ActionButton label={t('Phân loại tài liệu')} icon="pricetags-outline"
                onPress={onOrganize} disabled={busy} style={styles.cell} />
              <ActionButton label={document.favorite ? t('Bỏ yêu thích') : t('Đánh dấu yêu thích')}
                icon={document.favorite ? 'star' : 'star-outline'} onPress={onToggleFavorite} disabled={busy} style={styles.cell} />
              <ActionButton label={t('Đổi tên')} icon="create-outline" onPress={onRename} disabled={busy} style={styles.cell} />
              <ActionButton label={t('Xóa tài liệu')} icon="trash-outline" onPress={confirmDelete} disabled={busy} style={styles.cell} />
            </View>
          </View>
        )}
        renderItem={({ item, index }) => (
          <View style={ui.card}>
            <Text style={styles.pageLabel}>{t('Trang {0}', index + 1)}</Text>
            <Image source={{ uri: item.uri }} accessibilityLabel={t('Ảnh đã lưu của trang {0}', index + 1)}
              resizeMode="contain" resizeMethod="resize" style={styles.page} />
            {onEditPage || count > 1 ? (
              <View style={styles.row}>
                {onEditPage ? <ActionButton label={t('Chỉnh trang')} icon="create-outline"
                  disabled={busy} onPress={() => onEditPage(item)} style={styles.cell} /> : null}
                {count > 1 ? (
                  <>
                    <ActionButton label={t('Lên')} icon="chevron-up" disabled={busy || index === 0}
                      onPress={() => onMovePage(item.name, -1)} style={styles.cell} />
                    <ActionButton label={t('Xuống')} icon="chevron-down" disabled={busy || index === count - 1}
                      onPress={() => onMovePage(item.name, 1)} style={styles.cell} />
                    <ActionButton label={t('Xóa trang')} icon="trash-outline" disabled={busy}
                      onPress={() => confirmRemove(item.name, index + 1)} style={styles.cell} />
                  </>
                ) : null}
              </View>
            ) : null}
          </View>
        )}
      />
      <View style={ui.footer}>
        {message ? <Text accessibilityRole="alert" style={ui.body}>{message}</Text> : null}
        {onSettings ? <ActionButton label={t('Mở Cài đặt')} icon="settings-outline" onPress={onSettings} disabled={busy} /> : null}
        {failedAppend ? (
          <View style={styles.row}>
            <ActionButton label={t('Thử lưu trang mới')} icon="refresh-outline" style={styles.cell}
              onPress={failedAppend.retry} disabled={busy} />
            <ActionButton label={t('Bỏ trang chưa lưu')} style={styles.cell}
              onPress={failedAppend.discard} disabled={busy} />
          </View>
        ) : null}
        <View style={styles.row}>
          <ActionButton label={t('Thêm trang')} icon="scan-outline" onPress={onAdd} disabled={busy || !!failedAppend} style={styles.cell} />
          <ActionButton label={t('Xuất')} icon="share-outline" primary onPress={onExport} disabled={busy} style={styles.cell} />
        </View>
      </View>
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  list: { gap: space.md, padding: space.lg },
  cell: { flexGrow: 1 },
  pageLabel: { color: colors.text, fontSize: type.body, fontWeight: '700' },
  page: { width: '100%', aspectRatio: 1, backgroundColor: colors.field, borderRadius: radius.sm },
});
