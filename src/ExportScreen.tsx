import Ionicons from '@expo/vector-icons/Ionicons';
import { requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, Keyboard, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { createDocumentPdf, pdfFileName, prepareDocumentJpeg, saveDocumentPdf } from './documentOutput';
import { describeRecognitionError, recognizeDocumentLayout, type OcrEngine } from './documentText';
import { galleryFileName, saveGalleryJpeg } from './galleryExport';
import { useScrollMemory, type ScrollViewRef } from './ScrollMemory';
import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

type Format = 'pdf' | 'jpg';
type ExportAction = 'save' | 'save-all' | 'share';
type PdfPage = { index: number; included: boolean };

const formats = [
  { value: 'jpg', label: 'Ảnh JPG', icon: 'image-outline', hint: 'Mỗi trang là một ảnh' },
  { value: 'pdf', label: 'PDF', icon: 'document-text-outline', hint: 'Gộp các trang đã chọn' },
] as const;

export default function ExportScreen({ images, ocrEngines, onBack, documentName, scrollKey }: {
  scrollKey: string;
  images: string[];
  ocrEngines?: (OcrEngine | undefined)[];
  onBack: () => void;
  documentName?: string;
}) {
  const scroll = useScrollMemory<ScrollViewRef>('export:' + scrollKey);
  const pageScroll = useScrollMemory<ScrollViewRef>('export-pages:' + scrollKey, true);
  const { t, colors } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const canExportPdf = Platform.OS === 'android' || Platform.OS === 'ios';
  const [format, setFormat] = useState<Format>('jpg');
  const [name, setName] = useState(() => {
    if (documentName && pdfFileName(documentName)) return documentName;
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    const time = [now.getHours(), now.getMinutes()].map((part) => String(part).padStart(2, '0')).join('-');
    return t('Tài liệu {0} {1}', date, time);
  });
  const [multiple, setMultiple] = useState(false);
  const [selection, setSelection] = useState(() => new Set(images.length ? [0] : []));
  const [pdfPages, setPdfPages] = useState<PdfPage[]>(() => images.map((_, index) => ({ index, included: true })));
  const [searchable, setSearchable] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<{ current: number; total: number }>();
  const [toast, setToast] = useState<{ message: string; partial?: boolean }>();
  const [working, setWorking] = useState<ExportAction>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean; settings?: boolean }>();
  const exporting = useRef(false);
  const pdf = useRef<{ key: string; uri: string } | null>(null);
  const exportLayouts = useRef(new Map<number, string>());
  const jpegs = useRef(new Map<string, string>());
  const fileName = pdfFileName(name);
  const isPdf = format === 'pdf';
  const allPages = images.map((_, index) => index);
  const pdfSelection = pdfPages.filter(({ included }) => included);
  const pdfImages = pdfSelection.map(({ index }) => images[index]!);
  const sharePage = Array.from(selection).at(-1);
  const destination = Platform.OS === 'android' ? 'DCIM/Camera Scanner' : t('thư viện Ảnh');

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

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  function toggleMultiple() {
    if (multiple) setSelection(new Set(images.length ? [sharePage ?? 0] : []));
    setMultiple(!multiple);
    setNotice(undefined);
  }

  function togglePage(index: number) {
    setSelection((previous) => {
      if (!multiple) return new Set([index]);
      const next = new Set(previous);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
    setNotice(undefined);
  }

  function togglePdfPage(index: number) {
    setPdfPages((pages) => pages.map((page) => page.index === index ? { ...page, included: !page.included } : page));
    setNotice(undefined);
  }

  function movePdfPage(index: number, offset: -1 | 1) {
    setPdfPages((pages) => {
      const position = pages.findIndex((page) => page.index === index);
      const destination = position + offset;
      if (position < 0 || destination < 0 || destination >= pages.length) return pages;
      const reordered = [...pages];
      [reordered[position], reordered[destination]] = [reordered[destination]!, reordered[position]!];
      return reordered;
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

  async function collectPdfLayouts() {
    const missing = pdfSelection.filter(({ index }) => !exportLayouts.current.has(index));
    for (const [position, { index }] of missing.entries()) {
      setOcrProgress({ current: position + 1, total: missing.length });
      try {
        const layout = await recognizeDocumentLayout(images[index]!, ocrEngines?.[index]);
        exportLayouts.current.set(index, layout);
      } catch (error) {
        setNotice({
          message: t('Không thể tạo lớp chữ cho trang {0}. {1}', index + 1, describeRecognitionError(error, t)),
          error: true,
        });
        return;
      }
    }
    const layouts = pdfSelection.map(({ index }) => exportLayouts.current.get(index) ?? '');
    if (layouts.every((layout) => !layout)) {
      setNotice({ message: t('Không tìm thấy chữ trong các trang đã chọn. Bạn có thể tắt lớp chữ để xuất PDF ảnh.'), error: true });
      return;
    }
    return layouts;
  }

  async function exportDocument(action: ExportAction) {
    if (exporting.current || (isPdf ? !fileName || !pdfImages.length : action !== 'save-all' && !selection.size)) return;
    exporting.current = true;
    setWorking(action);
    setNotice(undefined);
    setToast(undefined);
    Keyboard.dismiss();
    try {
      if (action === 'share' && !await Sharing.isAvailableAsync()) {
        setNotice({ message: t('Thiết bị không hỗ trợ chia sẻ. Bạn vẫn có thể lưu tệp.'), error: true });
        return;
      }
      if (isPdf && fileName) {
        const layouts = searchable ? await collectPdfLayouts() : undefined;
        setOcrProgress(undefined);
        if (searchable && !layouts) return;
        const existing = pdf.current;
        const key = JSON.stringify([fileName, pdfImages, layouts]);
        const uri = existing?.key === key ? existing.uri : await createDocumentPdf(pdfImages, fileName, layouts);
        pdf.current = { key, uri };
        if (action === 'save') {
          const saved = await saveDocumentPdf(uri, fileName);
          if (saved) setToast({ message: t('Đã lưu tệp PDF.') });
          else setNotice({ message: t('Đã hủy lưu PDF.') });
        } else {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: t('Chia sẻ PDF') });
        }
      } else if (action === 'share') {
        if (sharePage === undefined) return;
        await Sharing.shareAsync(await jpegFor(sharePage), { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: t('Chia sẻ ảnh') });
      } else {
        if (Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) < 29)) {
          const permission = await requestPermissionsAsync(true);
          if (!permission.granted) {
            setNotice({
              message: t('Hãy cho phép lưu ảnh vào thư viện để dùng tính năng này.'),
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
          setToast({ message: t('Đã lưu {0} ảnh vào {1}.', savedCount, destination) });
        } else if (savedCount) {
          setToast({ message: t('Đã lưu {0}/{1} ảnh vào {2}.', savedCount, indices.length, destination), partial: true });
        } else {
          setNotice({ message: t('Không thể lưu ảnh. Hãy kiểm tra bản quét và thử lại.'), error: true });
        }
      }
    } catch {
      if (isPdf) pdf.current = null;
      else jpegs.current.clear();
      setNotice({
        message: isPdf ? t('Không thể xuất PDF. Hãy kiểm tra bản quét rồi thử lại.')
          : t('Không thể xuất ảnh. Hãy kiểm tra bản quét rồi thử lại.'),
        error: true,
      });
    } finally {
      exporting.current = false;
      setOcrProgress(undefined);
      setWorking(undefined);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Xuất tài liệu')} subtitle={t('{0} trang', images.length)} onBack={goBack} />
      <ScrollView {...scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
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
                <Text style={styles.label}>{label === 'PDF' ? label : t(label)}</Text>
                <Text style={ui.body}>{t(hint)}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={ui.heading}>{t('Ảnh JPG')}</Text>
        )}
        {isPdf ? (
          <>
            <View style={ui.card}>
              <Text style={styles.label}>{t('Tên tệp PDF')}</Text>
              <TextInput accessibilityLabel={t('Tên tệp PDF')} value={name} onChangeText={setName}
                editable={!working} maxLength={100} style={styles.input} />
              {!fileName ? <Text style={styles.error}>{t('Nhập tên hợp lệ, tối đa 96 ký tự.')}</Text> : null}
              <Text style={ui.body} accessibilityLiveRegion="polite">
                {pdfImages.length ? t('Khổ A4 · {0}/{1} trang đã chọn', pdfImages.length, images.length) : t('Chọn ít nhất một trang để xuất PDF.')}
              </Text>
              <Pressable accessibilityRole="checkbox" aria-checked={searchable} disabled={!!working}
                accessibilityLabel={t('PDF có thể tìm kiếm')} accessibilityHint={t('Thêm lớp chữ OCR để tìm và sao chép trong PDF.')}
                onPress={() => { setSearchable((enabled) => !enabled); setNotice(undefined); }}
                style={[styles.searchable, searchable && styles.selected]}>
                <Ionicons name={searchable ? 'checkbox' : 'square-outline'} size={22} color={colors.accent} />
                <View style={styles.searchableText}>
                  <Text style={styles.label}>{t('PDF có thể tìm kiếm')}</Text>
                  <Text style={ui.body}>{t('Thêm lớp chữ OCR để tìm và sao chép trong PDF.')}</Text>
                </View>
              </Pressable>
            </View>
            <View style={ui.card}>
              <Text accessibilityRole="header" style={styles.label}>{t('Trang trong PDF')}</Text>
              {pdfPages.map(({ index, included }, position) => (
                <View key={index} style={[styles.pdfRow, included && styles.selected]}>
                  <Pressable accessibilityRole="checkbox" accessibilityLabel={t('Trang {0}', index + 1)}
                    accessibilityState={{ checked: included, disabled: !!working }} disabled={!!working}
                    onPress={() => togglePdfPage(index)} style={styles.pdfPage}>
                    <Ionicons name={included ? 'checkbox' : 'square-outline'} size={22} color={colors.accent} />
                    <Image source={{ uri: images[index] }} resizeMode="contain" resizeMethod="resize" style={styles.pdfThumbnail} />
                    <Text style={styles.label}>{t('Trang {0}', index + 1)}</Text>
                  </Pressable>
                  {pdfPages.length > 1 ? (
                    <View style={styles.pdfControls}>
                      <PageMoveButton label={t('Đưa trang {0} lên', index + 1)} icon="chevron-up"
                        onPress={() => movePdfPage(index, -1)} disabled={!!working || position === 0} />
                      <PageMoveButton label={t('Đưa trang {0} xuống', index + 1)} icon="chevron-down"
                        onPress={() => movePdfPage(index, 1)} disabled={!!working || position === pdfPages.length - 1} />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </>
        ) : (
          <View style={ui.card}>
            <View style={styles.selectionHeader}>
              <Text style={styles.label} accessibilityLiveRegion="polite">
                {multiple ? t('Đã chọn {0}/{1} trang', selection.size, images.length) : t('Chọn ảnh để xuất')}
              </Text>
              {images.length > 1 ? (
                <ActionButton label={multiple ? t('Chọn từng ảnh') : t('Chọn nhiều')} disabled={!!working} onPress={toggleMultiple} />
              ) : null}
            </View>
            {multiple ? (
              <ActionButton label={selection.size === images.length ? t('Bỏ chọn tất cả') : t('Chọn tất cả')} disabled={!!working}
                onPress={() => { setSelection(new Set(selection.size === images.length ? [] : allPages)); setNotice(undefined); }} />
            ) : null}
            <ScrollView {...pageScroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pages}>
              {images.map((uri, index) => (
                <Pressable
                  key={index}
                  accessibilityRole={multiple ? 'checkbox' : 'radio'}
                  accessibilityLabel={t('Trang {0}', index + 1)}
                  accessibilityState={{ checked: selection.has(index), disabled: !!working }}
                  disabled={!!working}
                  onPress={() => togglePage(index)}
                  style={[styles.page, selection.has(index) && styles.selected]}
                >
                  <Image source={{ uri }} resizeMode="contain" resizeMethod="resize" style={styles.thumbnail} />
                  {multiple && selection.has(index) ? (
                    <View style={styles.pageCheck}><Ionicons name="checkmark" size={14} color={colors.onAccent} /></View>
                  ) : null}
                  <Text style={styles.pageLabel}>{t('Trang {0}', index + 1)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        {notice ? (
          <Text accessibilityRole="alert" style={notice.error ? styles.error : ui.body}>{notice.message}</Text>
        ) : null}
        {notice?.settings ? (
          <ActionButton label={t('Mở Cài đặt')} icon="settings-outline" onPress={() => {
            void Linking.openSettings().catch(() => setNotice({ message: t('Không thể mở Cài đặt.'), error: true }));
          }} />
        ) : null}
      </ScrollView>
      <View style={ui.footer}>
        {ocrProgress ? (
          <Text accessibilityLiveRegion="polite" style={ui.body}>
            {t('Đang nhận dạng {0}/{1} trang…', ocrProgress.current, ocrProgress.total)}
          </Text>
        ) : null}
        {toast ? (
          <View pointerEvents="none" style={styles.toast}>
            <Ionicons name={toast.partial ? 'information-circle' : 'checkmark-circle'} size={19} color={colors.accent} />
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.toastText}>{toast.message}</Text>
          </View>
        ) : null}
        <ActionButton
          primary icon="download-outline"
          label={isPdf ? t(Platform.OS === 'ios' ? 'Lưu PDF vào Tệp' : 'Lưu PDF vào thiết bị') : !multiple ? t('Lưu ảnh')
            : selection.size ? t('Lưu {0} ảnh đã chọn', selection.size) : t('Lưu ảnh đã chọn')}
          disabled={!!working || (isPdf ? !fileName || !pdfImages.length : !selection.size)}
          busy={working === 'save'} onPress={() => void exportDocument('save')}
        />
        <View style={styles.actions}>
          {!isPdf && multiple ? (
            <ActionButton label={t('Lưu tất cả ảnh')} style={styles.action} icon="images-outline"
              disabled={!!working}
              busy={working === 'save-all'} onPress={() => void exportDocument('save-all')} />
          ) : null}
          <ActionButton label={isPdf ? t('Chia sẻ PDF') : selection.size > 1 && sharePage !== undefined
            ? t('Chia sẻ trang {0}', sharePage + 1) : t('Chia sẻ ảnh')} style={styles.action} icon="share-outline"
            disabled={!!working || (isPdf ? !fileName || !pdfImages.length : sharePage === undefined)}
            busy={working === 'share'} onPress={() => void exportDocument('share')} />
        </View>
      </View>
    </View>
  );
}

function PageMoveButton({ label, icon, onPress, disabled }: {
  label: string;
  icon: 'chevron-up' | 'chevron-down';
  onPress: () => void;
  disabled: boolean;
}) {
  const { colors } = useAppearance();
  const styles = useStyles(createStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress} style={[styles.pageMove, disabled && styles.pageMoveDisabled]}>
      <Ionicons name={icon} size={18} color={colors.accent} />
    </Pressable>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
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
  pdfRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, paddingRight: space.xs },
  pdfPage: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 58, padding: space.sm },
  pdfThumbnail: { width: 34, height: 42, backgroundColor: colors.field, borderRadius: radius.sm },
  searchable: {
    flexDirection: 'row', alignItems: 'center', padding: space.md, gap: space.sm, minHeight: 48,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
  },
  searchableText: { flex: 1, gap: space.xs },
  pdfControls: { flexDirection: 'row', gap: space.xs },
  pageMove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm,
    backgroundColor: colors.surface },
  pageMoveDisabled: { opacity: 0.46 },
  toast: {
    position: 'absolute', bottom: '100%', marginBottom: space.sm, alignSelf: 'center', zIndex: 1,
    maxWidth: '90%', flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    elevation: 4,
  },
  toastText: { color: colors.text, fontSize: type.caption, flexShrink: 1 },
  pageLabel: { textAlign: 'center', fontWeight: '700', color: colors.text, fontSize: type.caption },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1 },
  error: { color: colors.error, fontSize: type.body },
});
