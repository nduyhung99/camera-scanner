import Ionicons from '@expo/vector-icons/Ionicons';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { createDocumentPdf, pdfFileName, prepareDocumentJpeg, saveDocumentPdf } from './documentOutput';
import { colors, radius, space, type } from './theme';
import { ActionButton, ScreenHeader, ui } from './ui';

type Format = 'pdf' | 'jpg';
type ExportAction = 'save' | 'save-all' | 'share';

const formats = [
  { value: 'jpg', label: 'Ảnh JPG', icon: 'image-outline', hint: 'Mỗi trang là một ảnh' },
  { value: 'pdf', label: 'PDF', icon: 'document-text-outline', hint: 'Gộp tất cả trang vào một tệp' },
] as const;

export default function ExportScreen({ images, onBack, documentName }: { images: string[]; onBack: () => void; documentName?: string }) {
  const canExportPdf = Platform.OS === 'android';
  const [format, setFormat] = useState<Format>('jpg');
  const [name, setName] = useState(() => {
    if (documentName && pdfFileName(documentName)) return documentName;
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    const time = [now.getHours(), now.getMinutes()].map((part) => String(part).padStart(2, '0')).join('-');
    return `Tài liệu ${date} ${time}`;
  });
  const [page, setPage] = useState(0);
  const [working, setWorking] = useState<ExportAction>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean; settings?: boolean }>();
  const [savedPages, setSavedPages] = useState<ReadonlySet<number>>(() => new Set<number>());
  const exporting = useRef(false);
  const pdf = useRef<{ name: string; uri: string } | null>(null);
  const jpegs = useRef(new Map<string, string>());
  const fileName = pdfFileName(name);
  const isPdf = format === 'pdf';

  function goBack() {
    if (!exporting.current) onBack();
  }

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!exporting.current) onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  async function jpegFor(index: number) {
    const source = images[index];
    if (!source) throw new Error('Missing scanned image');
    const existing = jpegs.current.get(source);
    if (existing) return existing;
    const uri = await prepareDocumentJpeg(source);
    jpegs.current.set(source, uri);
    return uri;
  }

  async function exportDocument(action: ExportAction) {
    if (exporting.current || (isPdf && !fileName)) return;
    exporting.current = true;
    setWorking(action);
    setNotice(undefined);
    Keyboard.dismiss();
    let savedCount = 0;
    try {
      if (action === 'share' && !await Sharing.isAvailableAsync()) {
        setNotice({ message: 'Thiết bị không hỗ trợ chia sẻ. Bạn vẫn có thể lưu tệp.', error: true });
        return;
      }
      if (isPdf && fileName) {
        const existing = pdf.current;
        const uri = existing?.name === fileName ? existing.uri : await createDocumentPdf(images, fileName);
        pdf.current = { name: fileName, uri };
        if (action === 'save') {
          const saved = await saveDocumentPdf(uri, fileName);
          setNotice({ message: saved ? 'Đã lưu tệp PDF.' : 'Đã hủy lưu PDF.' });
        } else {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Chia sẻ PDF' });
        }
      } else if (action === 'share') {
        await Sharing.shareAsync(await jpegFor(page), { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Chia sẻ ảnh' });
      } else {
        if (Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) < 29)) {
          const permission = await requestPermissionsAsync(true);
          if (!permission.granted) {
            setNotice({
              message: 'Hãy cho phép lưu ảnh vào thư viện để dùng tính năng này.',
              error: true,
              settings: !permission.canAskAgain,
            });
            return;
          }
        }
        const indices = action === 'save-all' ? images.map((_, index) => index) : [page];
        for (const index of indices) {
          if (savedPages.has(index)) continue;
          await Asset.create(await jpegFor(index));
          savedCount += 1;
          setSavedPages((previous) => new Set(previous).add(index));
        }
        setNotice({ message: savedCount ? `Đã lưu ${savedCount} ảnh vào thư viện.` : 'Các ảnh đã được lưu vào thư viện.' });
      }
    } catch {
      if (isPdf) pdf.current = null;
      else jpegs.current.clear();
      setNotice({
        message: savedCount ? `Đã lưu ${savedCount} ảnh. Hãy thử lại để lưu các trang còn lại.`
          : isPdf ? 'Không thể xuất PDF. Hãy kiểm tra bản quét rồi thử lại.'
            : 'Không thể xuất ảnh. Hãy kiểm tra bản quét rồi thử lại.',
        error: true,
      });
    } finally {
      exporting.current = false;
      setWorking(undefined);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Xuất tài liệu" subtitle={`${images.length} trang`} onBack={goBack} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {canExportPdf ? (
          <View style={styles.formats}>
            {formats.map(({ value, label, icon, hint }) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: format === value, disabled: !!working }}
                disabled={!!working}
                onPress={() => { setFormat(value); setNotice(undefined); }}
                style={[ui.card, styles.format, format === value && styles.selected]}
              >
                <Ionicons name={icon} color={colors.accent} size={23} />
                <Text style={styles.label}>{label}</Text>
                <Text style={ui.body}>{hint}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={ui.heading}>Ảnh JPG</Text>
        )}
        {isPdf ? (
          <View style={ui.card}>
            <Text style={styles.label}>Tên tệp PDF</Text>
            <TextInput accessibilityLabel="Tên tệp PDF" value={name} onChangeText={setName}
              editable={!working} maxLength={100} style={styles.input} />
            {!fileName ? <Text style={styles.error}>Nhập tên hợp lệ, tối đa 96 ký tự.</Text> : null}
            <Text style={ui.body}>Khổ A4 · {images.length} trang</Text>
          </View>
        ) : (
          <View style={ui.card}>
            <Text style={styles.label}>{images.length === 1 ? 'Trang 1' : 'Chọn trang để xuất'}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pages}>
              {images.map((uri, index) => (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`Trang ${index + 1}`}
                  accessibilityState={{ selected: page === index, disabled: !!working }}
                  disabled={!!working}
                  onPress={() => { setPage(index); setNotice(undefined); }}
                  style={[styles.page, page === index && styles.selected]}
                >
                  <Image source={{ uri }} resizeMode="contain" resizeMethod="resize" style={styles.thumbnail} />
                  <Text style={styles.pageLabel}>Trang {index + 1}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        {notice ? (
          <Text accessibilityRole="alert" style={notice.error ? styles.error : ui.body}>{notice.message}</Text>
        ) : null}
        {notice?.settings ? (
          <ActionButton label="Mở Cài đặt" icon="settings-outline" onPress={() => {
            void Linking.openSettings().catch(() => setNotice({ message: 'Không thể mở Cài đặt.', error: true }));
          }} />
        ) : null}
      </ScrollView>
      <View style={ui.footer}>
        <ActionButton
          primary icon="download-outline"
          label={isPdf ? 'Lưu PDF vào thiết bị' : savedPages.has(page) ? 'Ảnh này đã lưu' : 'Lưu ảnh vào thư viện'}
          disabled={!!working || (isPdf ? !fileName : savedPages.has(page))}
          busy={working === 'save'} onPress={() => void exportDocument('save')}
        />
        <View style={styles.actions}>
          {!isPdf && images.length > 1 ? (
            <ActionButton label="Lưu tất cả ảnh" style={styles.action} icon="images-outline"
              disabled={!!working || savedPages.size === images.length}
              busy={working === 'save-all'} onPress={() => void exportDocument('save-all')} />
          ) : null}
          <ActionButton label={isPdf ? 'Chia sẻ PDF' : 'Chia sẻ ảnh'} style={styles.action} icon="share-outline"
            disabled={!!working || (isPdf && !fileName)}
            busy={working === 'share'} onPress={() => void exportDocument('share')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.lg, padding: space.lg },
  formats: { flexDirection: 'row', gap: space.sm },
  format: { flex: 1, gap: space.xs },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  label: { color: colors.text, fontSize: type.body, fontWeight: '800' },
  input: {
    backgroundColor: colors.field, color: colors.text, borderColor: colors.border,
    borderWidth: 1, padding: space.md, minHeight: 48, borderRadius: radius.md, fontSize: type.body,
  },
  pages: { gap: space.sm },
  page: { width: 84, padding: space.xs, borderRadius: radius.md, borderColor: colors.border, borderWidth: 1, gap: space.xs },
  thumbnail: { height: 83, borderRadius: radius.sm, backgroundColor: colors.cameraBackground },
  pageLabel: { textAlign: 'center', fontWeight: '700', color: colors.text, fontSize: type.caption },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1 },
  error: { color: colors.error, fontSize: type.body },
});
