import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useScrollMemory, type ScrollViewRef } from './ScrollMemory';
import { useAppearance, useStyles } from './AppearanceProvider';
import {
  cleanLibraryLabel, libraryLabelKey, maxTagNameLength,
  type DocumentFolder, type DocumentOrganization, type StoredDocument,
} from './documentLibrary';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

export default function DocumentOrganizationScreen({ document, folders, onSave, onBack }: {
  document: StoredDocument;
  folders: DocumentFolder[];
  onSave: (changes: Pick<DocumentOrganization, 'folderId' | 'tags'>) => Promise<void>;
  onBack: () => void;
}) {
  const scroll = useScrollMemory<ScrollViewRef>('organization:' + document.id);
  const { t, colors } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [folderId, setFolderId] = useState(document.folderId);
  const [tags, setTags] = useState(document.tags);
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  function close() {
    if (!saving) onBack();
  }

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving) onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack, saving]);

  function tagsWithInput() {
    const tag = cleanLibraryLabel(input);
    return tag && !tags.some((item) => libraryLabelKey(item) === libraryLabelKey(tag)) ? [...tags, tag] : tags;
  }

  async function save() {
    if (saving) return;
    setError(false);
    setSaving(true);
    try {
      await onSave({ folderId, tags: tagsWithInput() });
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Phân loại tài liệu')} subtitle={document.title} onBack={close} />
      <ScrollView {...scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>{t('Thư mục')}</Text>
          <View accessibilityRole="radiogroup" style={styles.choices}>
            {[{ id: null, name: t('Chưa phân thư mục') }, ...folders].map(({ id, name }) => (
              <Pressable key={id ?? 'unfiled'} accessibilityRole="radio" aria-checked={folderId === id}
                disabled={saving} onPress={() => setFolderId(id)}
                style={[styles.choice, folderId === id && styles.selected]}>
                <Ionicons name={folderId === id ? 'radio-button-on' : 'radio-button-off'} color={colors.accent} size={18} />
                <Text style={styles.label}>{name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>{t('Nhãn')}</Text>
          {tags.length ? (
            <View style={styles.tags}>
              {tags.map((tag) => (
                <Pressable key={libraryLabelKey(tag)} accessibilityRole="button" accessibilityLabel={t('Gỡ nhãn {0}', tag)}
                  disabled={saving} onPress={() => setTags((items) => items.filter((item) => item !== tag))}
                  style={[styles.choice, styles.selected]}>
                  <Text style={styles.label}>{tag}</Text>
                  <Ionicons name="close-outline" color={colors.accent} size={18} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput accessibilityLabel={t('Tên nhãn')} placeholder={t('Nhập tên nhãn')} placeholderTextColor={colors.muted}
            value={input} onChangeText={setInput} editable={!saving} maxLength={maxTagNameLength} returnKeyType="done"
            onSubmitEditing={() => { setTags(tagsWithInput()); setInput(''); }} style={styles.input} />
          <ActionButton label={t('Thêm nhãn')} icon="add-outline" disabled={saving || !input.trim()}
            onPress={() => { setTags(tagsWithInput()); setInput(''); }} />
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{t('Không lưu được phân loại. Hãy thử lại.')}</Text> : null}
      </ScrollView>
      <View style={ui.footer}>
        <ActionButton primary label={t('Lưu phân loại')} icon="checkmark-outline" busy={saving} onPress={() => void save()} />
      </View>
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.md },
  choices: { gap: space.sm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, padding: space.sm,
    borderRadius: radius.md, borderColor: colors.border, borderWidth: 1,
  },
  selected: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  label: { color: colors.text, fontWeight: '600', flexShrink: 1 },
  input: {
    minHeight: 48, paddingHorizontal: space.md, color: colors.text, fontSize: type.body,
    backgroundColor: colors.field, borderRadius: radius.md, borderColor: colors.border, borderWidth: 1,
  },
  error: { color: colors.error, fontSize: type.body },
});
