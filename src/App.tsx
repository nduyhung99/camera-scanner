import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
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
import SettingsScreen, { type BackupAction, type BackupNotice } from './SettingsScreen';
import { captureDocument, pickDocumentImages } from './capture';
import CropScreen from './CropScreen';
import DocumentFoldersScreen from './DocumentFoldersScreen';
import DocumentLibraryScreen from './DocumentLibraryScreen';
import { defaultLibraryFilters } from './libraryFilters';
import DocumentNameScreen from './DocumentNameScreen';
import DocumentOcrScreen from './DocumentOcrScreen';
import DocumentOrganizationScreen from './DocumentOrganizationScreen';
import {
  appendDocumentPages, createLibraryBackup, deleteDocument, listDocumentFolders, listDocuments, moveDocumentPage,
  removeDocumentFolder, removeDocumentPage, renameDocument, replaceDocumentPage, restoreLibraryBackup, saveDocumentFolder, saveDocumentOrganization,
  saveDocumentPageText, saveNewDocument, type DocumentFolder, type DocumentOrganization,
  type PageInput, type StoredDocument,
} from './documentLibrary';
import EnhanceScreen from './EnhanceScreen';
import ExportScreen from './ExportScreen';
import { normalizeDocumentPhoto, prepareDocumentPhoto, type DocumentPhoto } from './documentCrop';
import { recognizeDocumentText, supportsDocumentText } from './documentText';
import { InvalidLibraryBackup } from './libraryBackupFormat';
import SavedDocumentScreen from './SavedDocumentScreen';
import { scanDocument } from './scanner';
import { AppearanceProvider, useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, AppTabs, ChoiceDialog, ScreenHeader, useUiStyles, type AppTab } from './ui';

const appIcon = require('../assets/icon.png');

type ScanSession = {
  id: number;
  images: PageInput[];
};

type CaptureTarget = { append: boolean; documentId?: string };
type CaptureMode = 'scanner' | 'camera' | 'photos';
type EditTarget = { documentId: string; page: StoredDocument['pages'][number] };
type PageTarget = CaptureTarget | EditTarget;
type PageEdit = 'crop' | 'filter' | -90 | 90;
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
  const [folders, setFolders] = useState<DocumentFolder[]>([]);
  const [libraryFilters, setLibraryFilters] = useState(defaultLibraryFilters);
  const [folderExpansion, setFolderExpansion] = useState<Record<string, boolean>>({});
  const [showFolders, setShowFolders] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [libraryStatus, setLibraryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [libraryAttempt, setLibraryAttempt] = useState(0);
  const [activeId, setActiveId] = useState<string>();
  const activeDocument = documents.find(({ id }) => id === activeId);
  const [nameRequest, setNameRequest] = useState<'new' | 'rename'>();
  const [nameError, setNameError] = useState<string>();
  const [mutating, setMutating] = useState(false);
  const [backupAction, setBackupAction] = useState<BackupAction>();
  const [backupNotice, setBackupNotice] = useState<BackupNotice>();
  const mutationInProgress = useRef(false);
  const [failedAppends, setFailedAppends] = useState<Record<string, PageInput[]>>({});
  const pendingPages = activeId ? failedAppends[activeId] : undefined;
  const [session, setSession] = useState<ScanSession | null>(null);
  const [pendingCrop, setPendingCrop] = useState<{ photo: DocumentPhoto; target: PageTarget } | null>(null);
  const [pendingEnhancement, setPendingEnhancement] = useState<{ uri: string; target: PageTarget } | null>(null);
  const [editChoice, setEditChoice] = useState<EditTarget>();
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
    Promise.all([listDocuments(), listDocumentFolders()]).then(([saved, savedFolders]) => {
      if (active) {
        setDocuments(saved);
        setFolders(savedFolders);
        setLibraryStatus('ready');
      }
    }, () => { if (active) setLibraryStatus('error'); });
    return () => { active = false; };
  }, [libraryAttempt]);

  const topLevel = !pendingCrop && !pendingEnhancement && !showExport && !nameRequest && !activeDocument && !showFolders;

  function selectTab(next: AppTab) {
    setTab(next);
    setActiveId(undefined);
    setShowFolders(false);
    setOrganizing(false);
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
    if (Platform.OS !== 'android' || pendingCrop || pendingEnhancement || showExport ||
      ocrPage !== undefined || nameRequest || showFolders || organizing) return;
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
  }, [activeId, nameRequest, ocrPage, pendingCrop, pendingEnhancement, showExport, showFolders, organizing, tab]);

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
      if (mode === 'photos') {
        const selected = await pickDocumentImages();
        if (selected.length === 0) return;
        const images: string[] = [];
        for (const uri of selected) images.push(await normalizeDocumentPhoto(uri));
        await finishCapture(images, target);
        return;
      }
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
      if (mode === 'photos') {
        setMessage(t('Không thể nhập ảnh. Hãy kiểm tra ảnh và thử lại.'));
      } else if (usedCamera) {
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

  async function choosePageEdit(action: PageEdit) {
    if (!editChoice || scanInProgress.current || mutationInProgress.current) return;
    const target = editChoice;
    const source = target.page.baseUri ?? target.page.uri;
    setEditChoice(undefined);
    setMessage(undefined);
    if (action === 'filter') {
      setPendingEnhancement({ uri: source, target });
      return;
    }
    scanInProgress.current = true;
    setScanning(true);
    try {
      if (action === 'crop') {
        const photo = await prepareDocumentPhoto(source);
        setPendingCrop({ photo, target });
      } else {
        setPendingEnhancement({ uri: await normalizeDocumentPhoto(source, action), target });
      }
    } catch {
      setMessage(t('Không thể mở ảnh để chỉnh sửa. Hãy thử lại.'));
    } finally {
      setScanning(false);
      scanInProgress.current = false;
    }
  }

  async function mutate<T>(operation: () => Promise<T>, onError: (error: unknown) => void): Promise<T | undefined> {
    if (mutationInProgress.current) return;
    mutationInProgress.current = true;
    setMutating(true);
    try {
      return await operation();
    } catch (error) {
      onError(error);
    } finally {
      mutationInProgress.current = false;
      setMutating(false);
    }
  }

  function refreshLibrary() {
    setLibraryStatus('loading');
    setLibraryAttempt((attempt) => attempt + 1);
  }

  async function runBackup(action: BackupAction) {
    await mutate(async () => {
      setBackupAction(action);
      setBackupNotice(undefined);
      try {
        if (action === 'export') {
          if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is unavailable');
          const archive = await createLibraryBackup();
          await Sharing.shareAsync(archive.uri, {
            mimeType: 'application/octet-stream', UTI: 'public.data', dialogTitle: t('Lưu hoặc chia sẻ bản sao lưu'),
          });
        } else {
          const picked = await File.pickFileAsync({});
          if (picked.canceled) return;
          const count = await restoreLibraryBackup(picked.result);
          refreshLibrary();
          setBackupNotice({ message: t('Đã khôi phục {0} tài liệu.', count) });
        }
      } finally {
        setBackupAction(undefined);
      }
    }, (error) => {
      const message = action === 'export'
        ? t('Không thể tạo hoặc chia sẻ bản sao lưu. Hãy thử lại.')
        : error instanceof InvalidLibraryBackup
          ? t('Tệp sao lưu bị hỏng hoặc không tương thích.')
          : t('Không thể khôi phục bản sao lưu. Hãy kiểm tra tệp và dung lượng trống.');
      setBackupNotice({ message, error: true });
    });
  }

  function upsertDocument(document: StoredDocument) {
    setDocuments((previous) => [document, ...previous.filter(({ id }) => id !== document.id)]
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)));
  }

  async function saveFolder(name: string, id?: string) {
    const saved = await saveDocumentFolder(name, id);
    setFolders((previous) => [saved, ...previous.filter((folder) => folder.id !== saved.id)]
      .sort((a, b) => a.name.localeCompare(b.name, preferences.language)));
  }

  async function removeFolder(id: string) {
    await removeDocumentFolder(id);
    setFolders((previous) => previous.filter((folder) => folder.id !== id));
    setDocuments((previous) => previous.map((document) => document.folderId === id ? { ...document, folderId: null } : document));
    setLibraryFilters((previous) => previous.folder === id ? { ...previous, folder: null } : previous);
  }

  async function toggleFavorite(document: StoredDocument) {
    setMessage(undefined);
    const updated = await mutate(() => saveDocumentOrganization(document.id, { favorite: !document.favorite }),
      () => setMessage(t('Không lưu được phân loại. Hãy thử lại.')));
    if (updated) upsertDocument(updated);
  }

  async function saveOrganization(id: string, changes: Pick<DocumentOrganization, 'folderId' | 'tags'>) {
    upsertDocument(await saveDocumentOrganization(id, changes));
    setOrganizing(false);
  }

  function forgetAppend(id: string) {
    setFailedAppends((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }

  async function appendPages(id: string, images: PageInput[]) {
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

  async function finishCapture(images: PageInput[], target: CaptureTarget) {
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

  async function finishEdit(target: EditTarget, uri: string, baseUri: string) {
    if (uri === target.page.uri) return;
    await mutate(async () => {
      const { document, page } = await replaceDocumentPage(target.documentId, target.page.name, { uri, baseUri });
      upsertDocument(document);
      setMessage(t('Đã cập nhật trang.'));
      if (target.page.text === undefined) return;
      try {
        const result = await recognizeDocumentText(page.uri, target.page.ocrEngine === 'tesseract' ? 'tesseract' : 'auto');
        upsertDocument(await saveDocumentPageText(target.documentId, page.name, result.text, result.engine));
      } catch {
        setMessage(t('Đã cập nhật ảnh. Hãy nhận dạng lại chữ cho trang này.'));
      }
    }, () => setMessage(t('Không thể cập nhật trang. Hãy thử lại.')));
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
            initialMode={'page' in pendingEnhancement.target ? 'original' : 'enhanced'}
            onCancel={() => {
              setPendingEnhancement(null);
              setMessage(t('Đã hủy chỉnh trang.'));
            }}
            onConfirm={(uri) => {
              const { target, uri: baseUri } = pendingEnhancement;
              setPendingEnhancement(null);
              if ('page' in target) void finishEdit(target, uri, baseUri);
              else void finishCapture([{ uri, baseUri }], target);
            }}
          />
        ) : pendingCrop ? (
          <CropScreen
            photo={pendingCrop.photo}
            startAtEdges={'page' in pendingCrop.target}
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
            images={activeDocument?.pages.map(({ uri }) => uri) ?? session?.images.map(pageUri) ?? []}
            ocrEngines={activeDocument?.pages.map(({ ocrEngine }) => ocrEngine)}
            documentName={activeDocument?.title} onBack={() => setShowExport(false)}
          />
        ) : ocrPage !== undefined && activeDocument ? (
          <DocumentOcrScreen document={activeDocument} initialPage={ocrPage} onBack={() => setOcrPage(undefined)}
            onRecognized={async (page, { text, engine }) => {
              upsertDocument(await saveDocumentPageText(activeDocument.id, page.name, text, engine));
            }} />
        ) : organizing && activeDocument ? (
          <DocumentOrganizationScreen document={activeDocument} folders={folders}
            onSave={(changes) => saveOrganization(activeDocument.id, changes)} onBack={() => setOrganizing(false)} />
        ) : activeDocument ? (
          <SavedDocumentScreen document={activeDocument} busy={mutating || scanning} message={message}
            folderName={folders.find(({ id }) => id === activeDocument.folderId)?.name}
            onOrganize={() => { setMessage(undefined); setOrganizing(true); }}
            onToggleFavorite={() => void toggleFavorite(activeDocument)}
            onSettings={showCameraSettings ? openCameraSettings : undefined}
            failedAppend={pendingPages ? {
              retry: () => void appendPages(activeDocument.id, pendingPages),
              discard: () => {
                forgetAppend(activeDocument.id);
                setMessage(t('Đã bỏ các trang chưa lưu.'));
              },
            } : undefined}
            onBack={closeDocument} onAdd={() => requestAppend({ append: true, documentId: activeDocument.id })}
            onEditPage={hasCameraChoice ? (page) => setEditChoice({ documentId: activeDocument.id, page }) : undefined}
            onExport={() => setShowExport(true)} onOcr={supportsDocumentText ? () => setOcrPage(0) : undefined} onRename={() => requestName('rename')}
            onMovePage={(name, direction) => void editPages(() => moveDocumentPage(activeDocument.id, name, direction))}
            onRemovePage={(name) => void editPages(() => removeDocumentPage(activeDocument.id, name))}
            onDelete={() => void removeDocument(activeDocument.id)} />
        ) : tab === 'settings' ? (
          <SettingsScreen backupAction={backupAction} backupNotice={backupNotice} busy={mutating}
            onBackup={(action) => void runBackup(action)} onLibraryChanged={refreshLibrary}
            runExclusive={async (operation) => { await mutate(operation, () => undefined); }} />
        ) : tab === 'info' ? (
          <AboutScreen />
        ) : showFolders ? (
          <DocumentFoldersScreen folders={folders} onSave={saveFolder} onRemove={removeFolder}
            onBack={() => setShowFolders(false)} />
        ) : tab === 'library' ? (
          <DocumentLibraryScreen documents={documents} folders={folders} filters={libraryFilters} folderExpansion={folderExpansion}
            onFolderExpansion={(keys, expanded) => setFolderExpansion((previous) => ({
              ...previous, ...Object.fromEntries(keys.map((key) => [key, expanded])),
            }))}
            onFilter={(changes) => setLibraryFilters((previous) => ({ ...previous, ...changes }))}
            onFolders={() => setShowFolders(true)} loading={libraryStatus === 'loading'}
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
                keyExtractor={(item, index) => `${index}-${pageUri(item)}`}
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
                renderItem={({ item, index }) => <ScanPage uri={pageUri(item)} page={index + 1} />}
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
              {hasCameraChoice && !session ? (
                <ActionButton icon="images-outline" label={t('Nhập ảnh')} disabled={scanning}
                  onPress={() => void scanPages('photos', { append: false })} />
              ) : null}
            </View>
          </>
        )}
        {topLevel ? <AppTabs active={tab} disabled={scanning || mutating} onChange={selectTab} /> : null}
        {captureChoice ? (
          <ChoiceDialog title={t('Thêm trang')} onCancel={() => setCaptureChoice(undefined)} choices={[
            { label: 'Google ML Kit', icon: 'scan-outline', onPress: () => chooseCaptureMode('scanner') },
            { label: t('Camera tùy chỉnh'), icon: 'camera-outline', onPress: () => chooseCaptureMode('camera') },
            { label: t('Nhập ảnh'), icon: 'images-outline', onPress: () => chooseCaptureMode('photos') },
          ]} />
        ) : null}
        {editChoice ? (
          <ChoiceDialog title={t('Chỉnh trang')} onCancel={() => setEditChoice(undefined)} choices={[
            { label: t('Cắt lại'), icon: 'crop-outline', onPress: () => void choosePageEdit('crop') },
            { label: t('Xoay trái'), icon: 'arrow-undo-outline', onPress: () => void choosePageEdit(-90) },
            { label: t('Xoay phải'), icon: 'arrow-redo-outline', onPress: () => void choosePageEdit(90) },
            { label: t('Đổi bộ lọc'), icon: 'sparkles-outline', onPress: () => void choosePageEdit('filter') },
          ]} />
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function pageUri(page: PageInput) {
  return typeof page === 'string' ? page : page.uri;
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
