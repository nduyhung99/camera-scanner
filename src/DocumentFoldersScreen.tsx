import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, BackHandler, FlatList, Keyboard, KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useScrollMemory } from './ScrollMemory';
import { useAppearance, useStyles } from './AppearanceProvider';
import { libraryLabelKey, maxFolderNameLength, type DocumentFolder } from './documentLibrary';
import type { Message } from './locale';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

export default function DocumentFoldersScreen({ folders, onSave, onRemove, onBack }: {
  folders: DocumentFolder[];
  onSave: (name: string, id?: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onBack: () => void;
}) {
  const scroll = useScrollMemory<FlatList<DocumentFolder>>('folders');
  const { t, colors } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message>();

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack, busy]);

  function resetForm() {
    setEditing(undefined);
    setName('');
    setError(undefined);
  }

  async function save() {
    if (!name.trim() || busy) return;
    if (folders.some((folder) => folder.id !== editing && libraryLabelKey(folder.name) === libraryLabelKey(name))) {
      setError('Tên thư mục đã tồn tại.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await onSave(name, editing);
      resetForm();
      Keyboard.dismiss();
    } catch {
      setError('Không lưu được thư mục. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await onRemove(id);
      if (id === editing) resetForm();
    } catch {
      setError('Không thể xóa thư mục. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <ScreenHeader title={t('Quản lý thư mục')} onBack={() => { if (!busy) onBack(); }} />
      <View style={styles.form}>
        <TextInput ref={inputRef} value={name} onChangeText={setName} editable={!busy} maxLength={maxFolderNameLength}
          accessibilityLabel={t('Tên thư mục')} placeholder={t('Nhập tên thư mục')} placeholderTextColor={colors.muted}
          returnKeyType="done" onSubmitEditing={() => void save()} style={styles.input} />
        {error ? <Text accessibilityRole="alert" style={styles.error}>{t(error)}</Text> : null}
        <View style={styles.row}>
          {editing ? <ActionButton label={t('Hủy')} disabled={busy} onPress={() => { resetForm(); Keyboard.dismiss(); }} /> : null}
          <ActionButton label={editing ? t('Lưu tên thư mục') : t('Tạo thư mục')} primary icon={editing ? 'checkmark-outline' : 'add-outline'}
            busy={busy} disabled={!name.trim()} style={styles.action} onPress={() => void save()} />
        </View>
      </View>
      <FlatList {...scroll} data={folders} keyExtractor={(folder) => folder.id} style={styles.screen}
        contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={ui.body}>{t('Chưa có thư mục.')}</Text>}
        renderItem={({ item }) => (
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.heading}>{item.name}</Text>
            <View style={styles.row}>
              <ActionButton label={t('Đổi tên')} icon="create-outline" disabled={busy} style={styles.action}
                onPress={() => { setEditing(item.id); setName(item.name); setError(undefined); inputRef.current?.focus(); }} />
              <ActionButton label={t('Xóa thư mục')} icon="trash-outline" disabled={busy} style={styles.action}
                onPress={() => Alert.alert(t('Xóa thư mục {0}?', item.name), t('Tài liệu trong thư mục sẽ chuyển về mục Chưa phân thư mục.'), [
                  { text: t('Hủy'), style: 'cancel' },
                  { text: t('Xóa thư mục'), style: 'destructive', onPress: () => void remove(item.id) },
                ])} />
            </View>
          </View>
        )}
      />
    </KeyboardAvoidingView>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  form: { paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm },
  list: { padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1 },
  input: {
    minHeight: 48, paddingHorizontal: space.md, color: colors.text, fontSize: type.body,
    backgroundColor: colors.field, borderRadius: radius.md, borderColor: colors.border, borderWidth: 1,
  },
  error: { color: colors.error, fontSize: type.body },
});
