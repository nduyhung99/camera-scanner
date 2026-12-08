import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { createDocumentPdf, pdfFileName, saveDocumentPdf } from './documentOutput';
import { colors } from './theme';

export default function ExportPdfScreen({ images, onBack }: { images: string[]; onBack: () => void }) {
  const [name, setName] = useState(() => {
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    const time = [now.getHours(), now.getMinutes()].map((part) => String(part).padStart(2, '0')).join('-');
    return `Tài liệu ${date} ${time}`;
  });
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean }>();
  const exporting = useRef(false);
  const previous = useRef<{ name: string; uri: string } | null>(null);
  const fileName = pdfFileName(name);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!exporting.current) onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  async function exportPdf(action: 'save' | 'share') {
    if (!fileName || exporting.current) return;
    exporting.current = true;
    setWorking(true);
    setNotice(undefined);
    Keyboard.dismiss();
    try {
      if (action === 'share' && !await Sharing.isAvailableAsync()) {
        setNotice({ message: 'Thiết bị không hỗ trợ chia sẻ. Bạn vẫn có thể lưu PDF.', error: true });
        return;
      }
      const existing = previous.current;
      const uri = existing?.name === fileName ? existing.uri : await createDocumentPdf(images, fileName);
      previous.current = { name: fileName, uri };
      if (action === 'save') {
        const saved = await saveDocumentPdf(uri, fileName);
        setNotice({ message: saved ? 'Đã lưu tệp PDF.' : 'Đã hủy lưu PDF.', error: false });
      } else {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Chia sẻ PDF' });
      }
    } catch {
      previous.current = null;
      setNotice({ message: 'Không thể xuất PDF. Hãy kiểm tra ảnh các trang và thử lại.', error: true });
    } finally {
      exporting.current = false;
      setWorking(false);
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>Xuất PDF</Text>
      <Text style={styles.body}>{images.length} trang · Khổ A4</Text>
      <Text style={styles.label}>Tên tệp</Text>
      <TextInput
        accessibilityLabel="Tên tệp PDF"
        value={name}
        onChangeText={setName}
        editable={!working}
        maxLength={100}
        style={styles.input}
      />
      {!fileName && <Text style={styles.error}>Nhập tên tệp hợp lệ, gồm tối đa 96 ký tự.</Text>}

      <Pressable
        accessibilityRole="button"
        disabled={!fileName || working}
        onPress={() => void exportPdf('save')}
        style={[styles.button, (!fileName || working) && styles.dimmed]}
      >
        {working ? <ActivityIndicator color={colors.onAccent} /> : null}
        <Text style={styles.buttonText}>{working ? 'Đang xử lý…' : 'Lưu vào thiết bị'}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={!fileName || working}
        onPress={() => void exportPdf('share')}
        style={[styles.secondary, (!fileName || working) && styles.dimmed]}
      >
        <Text style={styles.secondaryText}>Chia sẻ PDF</Text>
      </Pressable>

      {notice ? (
        <Text accessibilityRole="alert" style={notice.error ? styles.error : styles.body}>{notice.message}</Text>
      ) : null}
      <View style={styles.back}>
        <Pressable accessibilityRole="button" disabled={working} onPress={onBack} style={styles.secondary}>
          <Text style={styles.secondaryText}>Quay lại bản quét</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 14 },
  title: { color: colors.text, fontSize: 27, fontWeight: '800' },
  body: { color: colors.muted, fontSize: 16 },
  label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  input: {
    backgroundColor: colors.surface, color: colors.text, borderColor: colors.border,
    borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, fontSize: 16,
  },
  button: {
    minHeight: 50, padding: 10, borderRadius: 12, backgroundColor: colors.accent,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8,
  },
  buttonText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  secondary: { minHeight: 44, padding: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.accentSoft },
  secondaryText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  error: { color: colors.error, fontSize: 14 },
  back: { marginTop: 4 },
});
