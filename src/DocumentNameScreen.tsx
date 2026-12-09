import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { maxDocumentTitleLength } from './documentLibrary';
import { colors, radius, space, type } from './theme';
import { ActionButton, ScreenHeader, ui } from './ui';

export default function DocumentNameScreen({
  initialTitle, renaming, saving, error, onBack, onSave,
}: {
  initialTitle: string;
  renaming: boolean;
  saving: boolean;
  error?: string;
  onBack: () => void;
  onSave: (name: string) => void;
}) {
  const [title, setTitle] = useState(initialTitle);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving) onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack, saving]);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={renaming ? 'Đổi tên tài liệu' : 'Lưu vào tài liệu'} onBack={() => { if (!saving) onBack(); }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={ui.card}>
          <Text style={styles.label}>Tên tài liệu</Text>
          <TextInput accessibilityLabel="Tên tài liệu" style={styles.input} value={title} onChangeText={setTitle}
            maxLength={maxDocumentTitleLength} editable={!saving} placeholder="Nhập tên tài liệu"
            placeholderTextColor={colors.muted} />
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <ActionButton primary icon="checkmark" label={saving ? 'Đang lưu…' : 'Lưu tài liệu'}
          disabled={!title.trim()} busy={saving} onPress={() => onSave(title.trim())} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.lg },
  label: { color: colors.text, fontSize: type.body, fontWeight: '700' },
  input: {
    backgroundColor: colors.field, color: colors.text, borderColor: colors.border, borderWidth: 1,
    padding: space.md, minHeight: 48, borderRadius: radius.md, fontSize: type.body,
  },
  error: { color: colors.error, fontSize: type.body },
});
