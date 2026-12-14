import { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Image,
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import AboutScreen from './AboutScreen';
import SettingsScreen from './SettingsScreen';
import { captureDocument } from './capture';
import CropScreen from './CropScreen';
import DocumentLibraryScreen from './DocumentLibraryScreen';
import DocumentNameScreen from './DocumentNameScreen';
import DocumentOcrScreen from './DocumentOcrScreen';
import {
  appendDocumentPages, deleteDocument, listDocuments, moveDocumentPage, removeDocumentPage,
  renameDocument, saveDocumentPageText, saveNewDocument, type StoredDocument,
} from './documentLibrary';
import EnhanceScreen from './EnhanceScreen';
import ExportScreen from './ExportScreen';
import { prepareDocumentPhoto, type DocumentPhoto } from './documentCrop';
import { supportsDocumentText } from './documentText';
import SavedDocumentScreen from './SavedDocumentScreen';
import { scanDocument } from './scanner';
import { AppearanceProvider, useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, AppTabs, ChoiceDialog, ScreenHeader, useUiStyles, type AppTab } from './ui';

const appIcon = require('../assets/icon.png');

type ScanSession = {
  id: number;
  images: string[];
};

type CaptureTarget = { append: boolean; documentId?: string };
type CaptureMode = 'scanner' | 'camera';
const hasCameraChoice = Platform.OS === 'android';

export default function App() {
  return <AppearanceProvider><AppContent /></AppearanceProvider>;
}

function AppContent() {
  const { t, dark, preferences } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [tab, setTab] = useState<AppTab>('scan');
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [libraryStatus, setLibraryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [libraryAttempt, setLibraryAttempt] = useState(0);
  const [activeId, setActiveId] = useState<string>();
  const activeDocument = documents.find(({ id }) => id === activeId);
  const [nameRequest, setNameRequest] = useState<'new' | 'rename'>();
  const [nameError, setNameError] = useState<string>();
  const [mutating, setMutating] = useState(false);
  const mutationInProgress = useRef(false);
  const [failedAppends, setFailedAppends] = useState<Record<string, string[]>>({});
  const pendingPages = activeId ? failedAppends[activeId] : undefined;
  const [session, setSession] = useState<ScanSession | null>(null);
  const [pendingCrop, setPendingCrop] = useState<{ photo: DocumentPhoto; target: CaptureTarget } | null>(null);
  const [pendingEnhancement, setPendingEnhancement] = useState<{ uri: string; target: CaptureTarget } | null>(null);
  const [ocrPage, setOcrPage] = useState<number>();
  const [showExport, setShowExport] = useState(false);
  const [captureChoice, setCaptureChoice] = useState<CaptureTarget>();
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string>();
  const [showCameraSettings, setShowCameraSettings] = useState(false);
  const scanInProgress = useRef(false);
  const sessionCounter = useRef(0);

  useEffect(() => {
    let active = true;
    listDocuments().then((saved) => {
      if (active) {
        setDocuments(saved);
        setLibraryStatus('ready');
      }
    }, () => { if (active) setLibraryStatus('error'); });
    return () => { active = false; };
  }, [libraryAttempt]);

  const topLevel = !pendingCrop && !pendingEnhancement && !showExport && !nameRequest && !activeDocument;

  function selectTab(next: AppTab) {
    setTab(next);
    setActiveId(undefined);
    setMessage(undefined);
    setShowCameraSettings(false);
  }

  function openCameraSettings() {
    void Linking.openSettings().catch(() => {
      setMessage(t('Không thể mở Cài đặt. Hãy bật quyền Camera trong cài đặt ứng dụng.'));
    });
  }

  function closeDocument() {
    if (!scanInProgress.current && !mutationInProgress.current) selectTab('library');
  }

  useEffect(() => {
    if (Platform.OS !== 'android' || pendingCrop || pendingEnhancement || showExport || ocrPage !== undefined || nameRequest) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (scanInProgress.current || mutationInProgress.current) return true;
      if (activeId) {
        setActiveId(undefined);
        setMessage(undefined);
        return true;
      }
      if (tab !== 'scan') {
        setTab('scan');
        setMessage(undefined);
        return true;
      }
      return false;
    });
    return () => back.remove();
  }, [activeId, nameRequest, ocrPage, pendingCrop, pendingEnhancement, showExport, tab]);

  function requestAppend(target: CaptureTarget) {
    if (scanInProgress.current || mutationInProgress.current || pendingCrop) return;
    if (hasCameraChoice) setCaptureChoice(target);
    else void scanPages('scanner', target);
  }

  async function scanPages(mode: CaptureMode, target: CaptureTarget) {
    if (scanInProgress.current || mutationInProgress.current || pendingCrop) return;
    scanInProgress.current = true;
    if (tab === 'library' && !target.documentId) selectTab('scan');
    setScanning(true);
    setMessage(undefined);
    setShowCameraSettings(false);

    const usedCamera = mode === 'camera';
    try {
      const result = usedCamera ? await captureDocument(preferences.language) : await scanDocument();

      if (result.status === 'permission-denied') {
        setMessage(result.canAskAgain
          ? t('Hãy cho phép dùng camera để chụp trang tài liệu.')
          : t('Hãy bật quyền Camera cho Camera Scanner trong Cài đặt.'));
        setShowCameraSettings(!result.canAskAgain);
        return;
      }

      if (result.status === 'cancel') {
        setMessage(usedCamera ? t('Đã hủy chụp ảnh.') : t('Đã hủy phiên quét.'));
        return;
      }

      if (result.status === 'captured') {
        try {
          const photo = await prepareDocumentPhoto(result.uri);
          setPendingCrop({
            photo: { ...photo, manualCorners: result.manualCorners },
            target,
          });
          setMessage(undefined);
        } catch {
          setMessage(t('Không thể mở ảnh để chỉnh bốn góc. Hãy thử chụp lại.'));
        }
        return;
      }

      if (!result.scannedImages?.length) {
        setMessage(t('Phiên quét chưa có trang nào. Bạn có thể thử lại.'));
        return;
      }

      await finishCapture(result.scannedImages, target);
    } catch (error) {
      if (usedCamera) {
        setMessage(t('Không thể mở camera của thiết bị. Hãy kiểm tra camera và thử lại.'));
      } else if (getErrorCode(error) === 'ERR_SCAN_RESULT') {
        setMessage(t('Không thể đọc bản quét. Bạn có thể quét lại tài liệu.'));
      } else if (Platform.OS === 'ios') {
        setMessage(t('Không thể mở trình quét. Hãy kiểm tra quyền camera trong Cài đặt và thử lại.'));
      } else {
        setMessage(t('Không thể mở Google ML Kit. Hãy thử lại hoặc chọn Camera tùy chỉnh.'));
      }
    } finally {
      scanInProgress.current = false;
      setScanning(false);
    }
  }

  function chooseCaptureMode(mode: CaptureMode) {
    if (!captureChoice) return;
    setCaptureChoice(undefined);
    void scanPages(mode, captureChoice);
  }

  async function mutate<T>(operation: () => Promise<T>, onError: () => void): Promise<T | undefined> {
    if (mutationInProgress.current) return;
    mutationInProgress.current = true;
    setMutating(true);
    try {
      return await operation();
    } catch {
      onError();
    } finally {
      mutationInProgress.current = false;
      setMutating(false);
    }
  }

  function upsertDocument(document: StoredDocument) {
    setDocuments((previous) => [document, ...previous.filter(({ id }) => id !== document.id)]);
    setLibraryStatus('ready');
  }

  function forgetAppend(id: string) {
    setFailedAppends((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }

  async function appendPages(id: string, images: string[]) {
    setMessage(undefined);
    const updated = await mutate(() => appendDocumentPages(id, images), () => {
      setFailedAppends((previous) => ({ ...previous, [id]: images }));
      setMessage(t('Không thể lưu trang mới. Bạn có thể thử lại.'));
    });
    if (updated) {
      upsertDocument(updated);
      forgetAppend(id);
      setMessage(t('Đã thêm {0} trang.', images.length));
    }
  }

  async function finishCapture(images: string[], target: CaptureTarget) {
    if (target.documentId) {
      await appendPages(target.documentId, images);
      return;
    }
    sessionCounter.current += 1;
    const id = sessionCounter.current;
    setSession((previous) => ({
      id,
      images: target.append && previous ? [...previous.images, ...images] : images,
    }));
    if (target.append) setMessage(t('Đã thêm trang vào bản quét.'));
  }

  function requestName(request: 'new' | 'rename') {
    setNameError(undefined);
    setNameRequest(request);
  }

  async function saveTitle(title: string) {
    setNameError(undefined);
    const creating = nameRequest === 'new';
    const operation = creating && session ? () => saveNewDocument(title, session.images)
      : activeDocument ? () => renameDocument(activeDocument.id, title) : undefined;
    if (!operation) return;
    const document = await mutate(operation, () => setNameError(t('Không thể lưu tài liệu. Hãy thử lại.')));
    if (document) {
      upsertDocument(document);
      if (creating) setSession(null);
      setTab('library');
      setActiveId(document.id);
      setNameRequest(undefined);
      setMessage(creating ? t('Đã lưu tài liệu.') : undefined);
    }
  }

  async function editPages(operation: () => Promise<StoredDocument>) {
    setMessage(undefined);
    const document = await mutate(operation, () => setMessage(t('Không thể cập nhật trang. Hãy thử lại.')));
    if (document) upsertDocument(document);
  }

  async function removeDocument(id: string) {
    setMessage(undefined);
    const removed = await mutate(async () => { await deleteDocument(id); return true; },
      () => setMessage(t('Không thể xóa tài liệu. Hãy thử lại.')));
    if (removed) {
      forgetAppend(id);
      setDocuments((previous) => previous.filter((document) => document.id !== id));
      setActiveId(undefined);
    }
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={styles.screen}>
        {pendingEnhancement ? (
          <EnhanceScreen
            key={pendingEnhancement.uri}
            uri={pendingEnhancement.uri}
            onCancel={() => {
              setPendingEnhancement(null);
              setMessage(t('Đã hủy thêm trang.'));
            }}
            onConfirm={(uri) => {
              const target = pendingEnhancement.target;
              setPendingEnhancement(null);
              void finishCapture([uri], target);
            }}
          />
        ) : pendingCrop ? (
          <CropScreen
            photo={pendingCrop.photo}
            onCancel={() => {
              setPendingCrop(null);
              setMessage(t('Đã hủy chỉnh trang.'));
            }}
            onConfirm={(uri) => {
              setPendingEnhancement({ uri, target: pendingCrop.target });
              setPendingCrop(null);
              setMessage(undefined);
            }}
          />
        ) : nameRequest ? (
          <DocumentNameScreen initialTitle={nameRequest === 'rename' ? activeDocument?.title ?? '' : ''}
            renaming={nameRequest === 'rename'} saving={mutating} error={nameError}
            onBack={() => setNameRequest(undefined)} onSave={(title) => void saveTitle(title)} />
        ) : showExport && (activeDocument || session) ? (
          <ExportScreen
            images={activeDocument?.pages.map(({ uri }) => uri) ?? session?.images ?? []}
            ocrEngines={activeDocument?.pages.map(({ ocrEngine }) => ocrEngine)}
            documentName={activeDocument?.title} onBack={() => setShowExport(false)}
          />
        ) : ocrPage !== undefined && activeDocument ? (
          <DocumentOcrScreen document={activeDocument} initialPage={ocrPage} onBack={() => setOcrPage(undefined)}
            onRecognized={async (page, { text, engine }) => {
              upsertDocument(await saveDocumentPageText(activeDocument.id, page.name, text, engine));
            }} />
        ) : activeDocument ? (
          <SavedDocumentScreen document={activeDocument} busy={mutating || scanning} message={message}
            onSettings={showCameraSettings ? openCameraSettings : undefined}
            failedAppend={pendingPages ? {
              retry: () => void appendPages(activeDocument.id, pendingPages),
              discard: () => {
                forgetAppend(activeDocument.id);
                setMessage(t('Đã bỏ các trang chưa lưu.'));
              },
            } : undefined}
            onBack={closeDocument} onAdd={() => requestAppend({ append: true, documentId: activeDocument.id })}
            onExport={() => setShowExport(true)} onOcr={supportsDocumentText ? () => setOcrPage(0) : undefined} onRename={() => requestName('rename')}
            onMovePage={(name, direction) => void editPages(() => moveDocumentPage(activeDocument.id, name, direction))}
            onRemovePage={(name) => void editPages(() => removeDocumentPage(activeDocument.id, name))}
            onDelete={() => void removeDocument(activeDocument.id)} />
        ) : tab === 'settings' ? (
          <SettingsScreen />
        ) : tab === 'info' ? (
          <AboutScreen />
        ) : tab === 'library' ? (
          <DocumentLibraryScreen documents={documents} loading={libraryStatus === 'loading'}
            error={libraryStatus === 'error'} onRetry={() => {
              setLibraryStatus('loading');
              setLibraryAttempt((attempt) => attempt + 1);
            }}
            onOpen={(id, pageIndex) => {
              setMessage(undefined);
              setActiveId(id);
              setOcrPage(supportsDocumentText ? pageIndex : undefined);
            }}
            onScan={() => void scanPages('scanner', { append: false })} />
        ) : (
          <>
            <ScreenHeader title="Camera Scanner" icon="scan-outline" />

            {session ? (
              <FlatList
                key={session.id}
                style={styles.pages}
                contentContainerStyle={styles.pageList}
                data={session.images}
                keyExtractor={(uri, index) => `${index}-${uri}`}
                ListHeaderComponent={
                  <View style={styles.headerRow}>
                    <View>
                      <Text accessibilityRole="header" style={ui.heading}>{t('Bản quét')}</Text>
                      <Text style={ui.body}>{t('{0} trang', session.images.length)}</Text>
                    </View>
                    <ActionButton label={t('Xuất')} icon="share-outline" disabled={scanning}
                      onPress={() => setShowExport(true)} />
                  </View>
                }
                renderItem={({ item, index }) => <ScanPage uri={item} page={index + 1} />}
              />
            ) : (
              <View style={styles.empty}>
                <Image source={appIcon} style={styles.documentIcon} accessible={false} />
                <Text style={ui.heading}>{t('Chưa có bản quét')}</Text>
                <Text style={styles.emptyDescription}>{t('Đặt tài liệu trên mặt phẳng và để lộ cả bốn góc.')}</Text>
              </View>
            )}

            <View style={ui.footer}>
              {message ? (
                <Text accessibilityRole="alert" style={ui.body}>{message}</Text>
              ) : null}
              {showCameraSettings ? (
                <ActionButton label={t('Mở Cài đặt')} icon="settings-outline" disabled={scanning} onPress={openCameraSettings} />
              ) : null}
              {session ? (
                <ActionButton primary icon="save-outline" label={t('Lưu tài liệu')} disabled={scanning}
                  onPress={() => requestName('new')} />
              ) : null}
              <ActionButton
                primary={!session} icon="scan-outline" busy={scanning}
                label={scanning ? t('Đang quét…') : session ? t('Quét tài liệu mới') : t('Quét tài liệu')}
                onPress={() => void scanPages('scanner', { append: false })}
              />
              {hasCameraChoice ? (
                <ActionButton icon="camera-outline" disabled={scanning}
                  label={session ? t('Thêm trang') : t('Chụp bằng camera')}
                  onPress={() => {
                    if (session) requestAppend({ append: true });
                    else void scanPages('camera', { append: false });
                  }} />
              ) : null}
            </View>
          </>
        )}
        {topLevel ? <AppTabs active={tab} disabled={scanning || mutating} onChange={selectTab} /> : null}
        {captureChoice ? (
          <ChoiceDialog title={t('Chọn cách chụp')} onCancel={() => setCaptureChoice(undefined)} choices={[
            { label: 'Google ML Kit', icon: 'scan-outline', onPress: () => chooseCaptureMode('scanner') },
            { label: t('Camera tùy chỉnh'), icon: 'camera-outline', onPress: () => chooseCaptureMode('camera') },
          ]} />
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function getErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined;
}

function ScanPage({ uri, page }: { uri: string; page: number }) {
  const { t } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [imageUnavailable, setImageUnavailable] = useState(false);

  return (
    <View style={ui.card}>
      <Text style={styles.pageLabel}>{t('Trang {0}', page)}</Text>
      {imageUnavailable ? (
        <Text style={ui.body}>{t('Không thể mở ảnh trang này.')}</Text>
      ) : (
        <Image
          accessibilityLabel={t('Ảnh đã quét của trang {0}', page)}
          onError={() => setImageUnavailable(true)}
          resizeMode="contain"
          source={{ uri }}
          style={styles.pageImage}
        />
      )}
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  empty: { flex: 1, padding: space.xl, alignItems: 'center', justifyContent: 'center', gap: space.md },
  documentIcon: { width: 92, height: 92, borderRadius: radius.xl },
  emptyDescription: { color: colors.muted, textAlign: 'center', fontSize: type.body, lineHeight: 22 },
  pages: { flex: 1 },
  pageList: { gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.lg },
  pageLabel: { fontSize: type.caption, fontWeight: '700', color: colors.text },
  pageImage: { width: '100%', aspectRatio: 3 / 4, backgroundColor: colors.field, borderRadius: radius.sm },
});
