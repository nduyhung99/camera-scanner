import { SectionList, StyleSheet, Text, View } from 'react-native';

import { useScrollMemory } from './ScrollMemory';
import { useAppearance } from './AppearanceProvider';
import type { RemovedDocument } from './documentLibrary';
import { space } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

export default function RemovedDocumentsScreen({ documents, busy, message, onRestore, onBack }: {
  documents: RemovedDocument[];
  busy: boolean;
  message?: string;
  onRestore: (id: string) => void;
  onBack: () => void;
}) {
  const scroll = useScrollMemory<SectionList<RemovedDocument>>('removed');
  const { t } = useAppearance();
  const ui = useUiStyles();
  const sections = [
    { title: t('Thùng rác'), data: documents.filter(({ state }) => state === 'trash') },
    { title: t('Đã gỡ khỏi thiết bị'), data: documents.filter(({ state }) => state === 'hidden') },
  ].filter(({ data }) => data.length);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Khôi phục tài liệu')} onBack={onBack} />
      <SectionList {...scroll} sections={sections} keyExtractor={({ document }) => document.id}
        stickySectionHeadersEnabled={false} contentContainerStyle={styles.list}
        ListHeaderComponent={message ? <Text accessibilityRole="alert" style={ui.body}>{message}</Text> : undefined}
        ListEmptyComponent={<Text style={ui.body}>{t('Chưa có tài liệu để khôi phục.')}</Text>}
        renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={ui.heading}>{section.title}</Text>}
        renderItem={({ item }) => (
          <View style={ui.card}>
            <Text style={ui.heading}>{item.document.title}</Text>
            <Text style={ui.body}>{t('{0} trang', item.document.pages.length)}</Text>
            <ActionButton label={t('Khôi phục')} icon="arrow-undo-outline" disabled={busy}
              onPress={() => onRestore(item.document.id)} />
          </View>
        )} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { padding: space.lg, gap: space.md },
});
