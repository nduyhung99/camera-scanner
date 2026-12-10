import { Alert, FlatList, Image, StyleSheet, Text, View } from 'react-native';

import type { StoredDocument } from './documentLibrary';
import { colors, radius, space, type } from './theme';
import { ActionButton, ScreenHeader, ui } from './ui';

export default function SavedDocumentScreen({
  document, busy, message, failedAppend, onBack, onAdd, onExport, onRename, onMovePage, onRemovePage, onDelete, onSettings, onOcr,
}: {
  document: StoredDocument;
  busy: boolean;
  message?: string;
  failedAppend?: { retry: () => void; discard: () => void };
  onBack: () => void;
  onAdd: () => void;
  onExport: () => void;
  onRename: () => void;
  onMovePage: (name: string, direction: -1 | 1) => void;
  onRemovePage: (name: string) => void;
  onDelete: () => void;
  onSettings?: () => void;
  onOcr?: () => void;
}) {
  const count = document.pages.length;

  function confirmDelete() {
    Alert.alert('Xóa tài liệu?', `Tài liệu “${document.title}” và ${count} trang sẽ bị xóa khỏi thư viện.`, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa tài liệu', style: 'destructive', onPress: onDelete },
    ]);
  }

  function confirmRemove(name: string, number: number) {
    Alert.alert(`Xóa trang ${number}?`, 'Trang này sẽ bị xóa khỏi tài liệu.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa trang', style: 'destructive', onPress: () => onRemovePage(name) },
    ]);
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={document.title} subtitle={`${count} trang`} onBack={onBack} />
      <FlatList
        data={document.pages} keyExtractor={(item) => item.name} style={styles.screen}
        contentContainerStyle={styles.list}
        ListHeaderComponent={(
          <View style={styles.row}>
            {onOcr ? <ActionButton label="Nhận dạng chữ" icon="text-outline" onPress={onOcr} disabled={busy} style={styles.cell} /> : null}
            <ActionButton label="Đổi tên" icon="create-outline" onPress={onRename} disabled={busy} style={styles.cell} />
            <ActionButton label="Xóa tài liệu" icon="trash-outline" onPress={confirmDelete} disabled={busy} style={styles.cell} />
          </View>
        )}
        renderItem={({ item, index }) => (
          <View style={ui.card}>
            <Text style={styles.pageLabel}>Trang {index + 1}</Text>
            <Image source={{ uri: item.uri }} accessibilityLabel={`Ảnh đã lưu của trang ${index + 1}`}
              resizeMode="contain" resizeMethod="resize" style={styles.page} />
            {count > 1 ? (
              <View style={styles.row}>
                <ActionButton label="Lên" icon="chevron-up" disabled={busy || index === 0}
                  onPress={() => onMovePage(item.name, -1)} style={styles.cell} />
                <ActionButton label="Xuống" icon="chevron-down" disabled={busy || index === count - 1}
                  onPress={() => onMovePage(item.name, 1)} style={styles.cell} />
                <ActionButton label="Xóa trang" icon="trash-outline" disabled={busy}
                  onPress={() => confirmRemove(item.name, index + 1)} style={styles.cell} />
              </View>
            ) : null}
          </View>
        )}
      />
      <View style={ui.footer}>
        {message ? <Text accessibilityRole="alert" style={ui.body}>{message}</Text> : null}
        {onSettings ? <ActionButton label="Mở Cài đặt" icon="settings-outline" onPress={onSettings} disabled={busy} /> : null}
        {failedAppend ? (
          <View style={styles.row}>
            <ActionButton label="Thử lưu trang mới" icon="refresh-outline" style={styles.cell}
              onPress={failedAppend.retry} disabled={busy} />
            <ActionButton label="Bỏ trang chưa lưu" style={styles.cell}
              onPress={failedAppend.discard} disabled={busy} />
          </View>
        ) : null}
        <View style={styles.row}>
          <ActionButton label="Thêm trang" icon="scan-outline" onPress={onAdd} disabled={busy || !!failedAppend} style={styles.cell} />
          <ActionButton label="Xuất" icon="share-outline" primary onPress={onExport} disabled={busy} style={styles.cell} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  list: { gap: space.md, padding: space.lg },
  cell: { flexGrow: 1 },
  pageLabel: { color: colors.text, fontSize: type.body, fontWeight: '700' },
  page: { width: '100%', aspectRatio: 1, backgroundColor: colors.field, borderRadius: radius.sm },
});
