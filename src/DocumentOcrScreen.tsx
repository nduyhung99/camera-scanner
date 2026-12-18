import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { StoredDocument } from './documentLibrary';
import {
  describeRecognitionError, ocrEngineLabels, recognizeDocumentText, supportsMlKitText,
  type OcrMode, type RecognitionResult,
} from './documentText';
import { useScrollMemory, type ScrollViewRef } from './ScrollMemory';
import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ChoiceDialog, ScreenHeader, useUiStyles } from './ui';

type Page = StoredDocument['pages'][number];

export default function DocumentOcrScreen({ document, initialPage, onBack, onRecognized }: {
  document: StoredDocument;
  initialPage: number;
  onBack: () => void;
  onRecognized: (page: Page, result: RecognitionResult) => Promise<void>;
}) {
  const scroll = useScrollMemory<ScrollViewRef>('ocr:' + document.id);
  const pageScroll = useScrollMemory<ScrollViewRef>('ocr-pages:' + document.id, true);
  const { t, colors } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [pageIndex, setPageIndex] = useState(initialPage);
  const [progress, setProgress] = useState<{ current: number; total: number }>();
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [unsaved, setUnsaved] = useState<Record<string, RecognitionResult>>({});
  const [ocrChoice, setOcrChoice] = useState<Page>();
  const scanning = useRef(false);
  const current = document.pages[pageIndex];
  const currentUnsaved = current ? unsaved[current.name] : undefined;
  const currentText = currentUnsaved?.text ?? current?.text;
  const currentEngine = currentUnsaved?.engine ?? current?.ocrEngine;
  const pending = document.pages.filter(({ name, text }) => text === undefined || unsaved[name] !== undefined);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!scanning.current) onBack();
      return true;
    });
    return () => listener.remove();
  }, [onBack]);

  async function recognize(pages: Page[], mode: OcrMode = 'auto') {
    if (scanning.current || !pages.length) return;
    scanning.current = true;
    setNotice(undefined);
    let completed = 0;
    let firstFailure: string | undefined;
    try {
      for (const [index, page] of pages.entries()) {
        setProgress({ current: index + 1, total: pages.length });
        const pageNumber = document.pages.findIndex(({ name }) => name === page.name) + 1;
        let result: RecognitionResult;
        try {
          result = unsaved[page.name] ?? await recognizeDocumentText(page.uri, mode);
        } catch (error) {
          firstFailure ??= t('Trang {0}. {1}', pageNumber, describeRecognitionError(error, t));
          continue;
        }
        try {
          await onRecognized(page, result);
          completed++;
          setUnsaved((previous) => {
            if (previous[page.name] === undefined) return previous;
            const next = { ...previous };
            delete next[page.name];
            return next;
          });
        } catch {
          setUnsaved((previous) => ({ ...previous, [page.name]: result }));
          firstFailure ??= t('Trang {0}. Đã nhận dạng nhưng chưa lưu được văn bản (OCR-SAVE).', pageNumber);
        }
      }
      const summary = completed === pages.length ? t('Đã xử lý {0} trang.', completed)
        : t('Đã lưu kết quả cho {0}/{1} trang.', completed, pages.length);
      setNotice(firstFailure
        ? { message: pages.length === 1 ? firstFailure : `${summary}\n${firstFailure}`, error: true }
        : { message: summary });
    } finally {
      scanning.current = false;
      setProgress(undefined);
    }
  }

  function recognizeCurrentPage() {
    if (!current || scanning.current) return;
    if (supportsMlKitText && !currentUnsaved) setOcrChoice(current);
    else void recognize([current]);
  }

  function chooseOcrMode(mode: OcrMode) {
    if (!ocrChoice) return;
    setOcrChoice(undefined);
    void recognize([ocrChoice], mode);
  }

  async function copyText(text: string) {
    try {
      if (!await Clipboard.setStringAsync(text)) throw new Error('Clipboard unavailable');
      setNotice({ message: t('Đã sao chép văn bản.') });
    } catch {
      setNotice({ message: t('Không thể sao chép văn bản. Hãy thử lại.'), error: true });
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Nhận dạng chữ')} subtitle={document.title} onBack={() => { if (!scanning.current) onBack(); }} />
      <View style={styles.pagePicker}>
        <ScrollView {...pageScroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pageList}>
          {document.pages.map((page, index) => (
            <Pressable key={page.name} accessibilityRole="radio" accessibilityLabel={t('Trang {0}', index + 1)}
              accessibilityState={{ checked: pageIndex === index, disabled: !!progress }} disabled={!!progress}
              onPress={() => { setPageIndex(index); setNotice(undefined); }}
              style={[styles.page, pageIndex === index && styles.selected]}>
              <Image source={{ uri: page.uri }} resizeMode="contain" resizeMethod="resize" style={styles.thumbnail} />
              <View style={styles.pageLabel}>
                {page.text !== undefined ? <Ionicons name="checkmark-circle" color={colors.accent} size={14} /> : null}
                <Text style={styles.label}>{t('Trang {0}', index + 1)}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <ScrollView {...scroll} contentContainerStyle={styles.content}>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>{t('Văn bản trang {0}', pageIndex + 1)}</Text>
          {currentEngine ? <Text style={ui.body}>{t('Nhận dạng bằng {0}', ocrEngineLabels[currentEngine])}</Text> : null}
          {currentUnsaved !== undefined ? <Text style={styles.error}>{t('Kết quả chưa được lưu.')}</Text> : null}
          {currentText ? (
            <Text selectable style={styles.recognized}>{currentText}</Text>
          ) : (
            <Text style={ui.body}>
              {currentText === '' ? t('Không tìm thấy văn bản trên trang này.') : t('Trang này chưa được nhận dạng.')}
            </Text>
          )}
        </View>
        {notice ? <Text accessibilityRole="alert" style={notice.error ? styles.error : ui.body}>{notice.message}</Text> : null}
      </ScrollView>

      <View style={ui.footer}>
        {progress ? (
          <Text accessibilityLiveRegion="polite" style={ui.body}>{t('Đang nhận dạng {0}/{1} trang…', progress.current, progress.total)}</Text>
        ) : null}
        <ActionButton primary icon="scan-outline" label={currentUnsaved !== undefined ? t('Thử lưu văn bản')
          : current?.text !== undefined ? t('Nhận dạng lại trang') : t('Nhận dạng trang')}
          busy={!!progress} disabled={!current} onPress={recognizeCurrentPage} />
        <View style={styles.actions}>
          {document.pages.length > 1 && pending.length ? (
            <ActionButton icon="document-text-outline" label={pending.length === document.pages.length
              ? t('Nhận dạng tất cả') : t('Nhận dạng trang còn lại')} style={styles.action} disabled={!!progress}
              onPress={() => void recognize(pending)} />
          ) : null}
          {currentText ? (
            <ActionButton icon="copy-outline" label={t('Sao chép văn bản')} style={styles.action} disabled={!!progress}
              onPress={() => void copyText(currentText)} />
          ) : null}
        </View>
      </View>
      {ocrChoice ? (
        <ChoiceDialog title={t('Chọn bộ nhận dạng')} onCancel={() => setOcrChoice(undefined)} choices={[
          { label: ocrEngineLabels['ml-kit'], icon: 'scan-outline', onPress: () => chooseOcrMode('ml-kit') },
          { label: ocrEngineLabels.tesseract, icon: 'text-outline', onPress: () => chooseOcrMode('tesseract') },
        ]} />
      ) : null}
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  pagePicker: { paddingVertical: space.sm },
  pageList: { gap: space.sm, paddingHorizontal: space.lg },
  page: { width: 90, borderRadius: radius.md, backgroundColor: colors.surface, padding: space.xs, gap: space.xs,
    borderWidth: 1, borderColor: colors.border },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  thumbnail: { height: 70, borderRadius: radius.sm, backgroundColor: colors.field },
  pageLabel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  label: { color: colors.text, fontSize: type.caption, fontWeight: '700' },
  content: { padding: space.lg, gap: space.md },
  recognized: { color: colors.text, fontSize: type.body, lineHeight: 23 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1 },
  error: { color: colors.error, fontSize: type.body },
});
