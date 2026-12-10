import Ionicons from '@expo/vector-icons/Ionicons';
import { requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Image, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { createDocumentPdf, pdfFileName, prepareDocumentJpeg, saveDocumentPdf } from './documentOutput';
import { galleryFileName, saveGalleryJpeg } from './galleryExport';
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
  const [selection, setSelection] = useState(() => new Set(images.length ? [0] : []));
  const [working, setWorking] = useState<ExportAction>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean; settings?: boolean }>();
  const exporting = useRef(false);
  const pdf = useRef<{ name: string; uri: string } | null>(null);
  const jpegs = useRef(new Map<string, string>());
  const fileName = pdfFileName(name);
  const isPdf = format === 'pdf';
  const allPages = images.map((_, index) => index);
  const sharePage = Array.from(selection).at(-1);
  const destination = Platform.OS === 'android' ? 'DCIM/Camera Scanner' : 'thư viện Ảnh';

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

  function togglePage(index: number) {
    setSelection((previous) => {
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
    setNotice(undefined);
  }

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
    if (exporting.current || (isPdf && !fileName) || (!isPdf && action !== 'save-all' && !selection.size)) return;
    exporting.current = true;
    setWorking(action);
    setNotice(undefined);
    Keyboard.dismiss();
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
        if (sharePage === undefined) return;
        await Sharing.shareAsync(await jpegFor(sharePage), { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Chia sẻ ảnh' });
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
        const indices = action === 'save-all' ? allPages : allPages.filter((index) => selection.has(index));
        const date = new Date();
        let savedCount = 0;
        for (const index of indices) {
          try {
            await saveGalleryJpeg(images[index]!, galleryFileName(documentName, index + 1, date));
            savedCount++;
          } catch {
            // A broken source page should not prevent the rest of the selection from being saved.
          }
        }
        if (savedCount === indices.length) {
          Alert.alert('Đã lưu ảnh', `Đã lưu ${savedCount} ảnh vào ${destination}.`);
        } else if (savedCount) {
          Alert.alert('Đã lưu một phần', `Đã lưu ${savedCount}/${indices.length} ảnh vào ${destination}.`);
        } else {
          setNotice({ message: 'Không thể lưu ảnh. Hãy kiểm tra bản quét và thử lại.', error: true });
        }
      }
    } catch {
      if (isPdf) pdf.current = null;
      else jpegs.current.clear();
      setNotice({
        message: isPdf ? 'Không thể xuất PDF. Hãy kiểm tra bản quét rồi thử lại.'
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
            <View style={styles.selectionHeader}>
              <Text style={styles.label} accessibilityLiveRegion="polite">{`Đã chọn ${selection.size}/${images.length} trang`}</Text>
              {images.length > 1 ? (
                <ActionButton label={selection.size === images.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'} disabled={!!working}
                  onPress={() => { setSelection(new Set(selection.size === images.length ? [] : allPages)); setNotice(undefined); }} />
              ) : null}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pages}>
              {images.map((uri, index) => (
                <Pressable
                  key={index}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Trang ${index + 1}`}
                  accessibilityState={{ checked: selection.has(index), disabled: !!working }}
                  disabled={!!working}
                  onPress={() => togglePage(index)}
                  style={[styles.page, selection.has(index) && styles.selected]}
                >
                  <Image source={{ uri }} resizeMode="contain" resizeMethod="resize" style={styles.thumbnail} />
                  {selection.has(index) ? (
                    <View style={styles.pageCheck}><Ionicons name="checkmark" size={14} color={colors.onAccent} /></View>
                  ) : null}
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
          label={isPdf ? 'Lưu PDF vào thiết bị' : selection.size ? `Lưu ${selection.size} ảnh đã chọn` : 'Lưu ảnh đã chọn'}
          disabled={!!working || (isPdf ? !fileName : !selection.size)}
          busy={working === 'save'} onPress={() => void exportDocument('save')}
        />
        <View style={styles.actions}>
          {!isPdf && images.length > 1 ? (
            <ActionButton label="Lưu tất cả ảnh" style={styles.action} icon="images-outline"
              disabled={!!working}
              busy={working === 'save-all'} onPress={() => void exportDocument('save-all')} />
          ) : null}
          <ActionButton label={isPdf ? 'Chia sẻ PDF' : selection.size > 1 && sharePage !== undefined
            ? `Chia sẻ trang ${sharePage + 1}` : 'Chia sẻ ảnh'} style={styles.action} icon="share-outline"
            disabled={!!working || (isPdf ? !fileName : sharePage === undefined)}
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
  selectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  pageCheck: { position: 'absolute', top: space.sm, right: space.sm, borderRadius: radius.md, padding: 3, backgroundColor: colors.accent },
  pages: { gap: space.sm },
  page: { width: 84, padding: space.xs, borderRadius: radius.md, borderColor: colors.border, borderWidth: 1, gap: space.xs },
  thumbnail: { height: 83, borderRadius: radius.sm, backgroundColor: colors.cameraBackground },
  pageLabel: { textAlign: 'center', fontWeight: '700', color: colors.text, fontSize: type.caption },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1 },
  error: { color: colors.error, fontSize: type.body },
});
