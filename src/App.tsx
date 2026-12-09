import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Image,
  Linking,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import AboutScreen from './AboutScreen';
import { captureDocument } from './capture';
import CropScreen from './CropScreen';
import EnhanceScreen from './EnhanceScreen';
import ExportPdfScreen from './ExportPdfScreen';
import { prepareDocumentPhoto, type DocumentPhoto } from './documentCrop';
import { scanDocument } from './scanner';
import { colors } from './theme';

type ScanSession = {
  id: number;
  images: string[];
};

export default function App() {
  const [showInfo, setShowInfo] = useState(false);
  const [session, setSession] = useState<ScanSession | null>(null);
  const [pendingCrop, setPendingCrop] = useState<{ photo: DocumentPhoto; append: boolean } | null>(null);
  const [pendingEnhancement, setPendingEnhancement] = useState<{ uri: string; append: boolean } | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string>();
  const [showCameraSettings, setShowCameraSettings] = useState(false);
  const scanInProgress = useRef(false);
  const sessionCounter = useRef(0);

  useEffect(() => {
    if (!showInfo || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setShowInfo(false);
      return true;
    });
    return () => subscription.remove();
  }, [showInfo]);

  async function scanPages(mode: 'scan' | 'camera') {
    if (scanInProgress.current || pendingCrop) return;

    scanInProgress.current = true;
    setScanning(true);
    setMessage(undefined);
    setShowCameraSettings(false);

    let usedCamera = mode === 'camera';
    try {
      const result = mode === 'camera'
        ? await captureDocument()
        : await scanDocument().catch((error: unknown) => {
          const code = getErrorCode(error);
          if (Platform.OS !== 'android' || (code !== 'ERR_SCAN_SDK' && code !== 'ERR_SCAN_LAUNCH')) {
            throw error;
          }
          usedCamera = true;
          setMessage('Không mở được trình quét tự động. Đang chuyển sang chụp bằng camera.');
          return captureDocument();
        });

      if (result.status === 'permission-denied') {
        setMessage(result.canAskAgain
          ? 'Hãy cho phép dùng camera để chụp trang tài liệu.'
          : 'Hãy bật quyền Camera cho Camera Scanner trong Cài đặt.');
        setShowCameraSettings(!result.canAskAgain);
        return;
      }

      if (result.status === 'cancel') {
        setMessage(usedCamera ? 'Đã hủy chụp ảnh.' : 'Đã hủy phiên quét.');
        return;
      }

      if (result.status === 'captured') {
        try {
          const photo = await prepareDocumentPhoto(result.uri);
          setPendingCrop({
            photo: { ...photo, manualCorners: result.manualCorners },
            append: mode === 'camera',
          });
          setMessage(undefined);
        } catch {
          setMessage('Không thể mở ảnh để chỉnh bốn góc. Hãy thử chụp lại.');
        }
        return;
      }

      if (!result.scannedImages?.length) {
        setMessage('Phiên quét chưa có trang nào. Bạn có thể thử lại.');
        return;
      }

      savePages(result.scannedImages, false);
    } catch (error) {
      if (usedCamera) {
        setMessage('Không thể mở camera của thiết bị. Hãy kiểm tra camera và thử lại.');
      } else if (getErrorCode(error) === 'ERR_SCAN_RESULT') {
        setMessage('Không thể đọc bản quét. Bạn có thể quét lại tài liệu.');
      } else if (Platform.OS === 'ios') {
        setMessage('Không thể mở trình quét. Hãy kiểm tra quyền camera trong Cài đặt và thử lại.');
      } else {
        setMessage('Không thể mở trình quét. Hãy quay lại ứng dụng và thử lại.');
      }
    } finally {
      scanInProgress.current = false;
      setScanning(false);
    }
  }

  function savePages(images: string[], append: boolean) {
    sessionCounter.current += 1;
    const id = sessionCounter.current;
    setSession((previous) => ({
      id,
      images: append && previous ? [...previous.images, ...images] : images,
    }));
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView
        edges={showInfo ? ['top', 'left', 'right'] : undefined}
        style={styles.screen}
      >
        {pendingEnhancement ? (
          <EnhanceScreen
            key={pendingEnhancement.uri}
            uri={pendingEnhancement.uri}
            onCancel={() => {
              setPendingEnhancement(null);
              setMessage('Đã hủy thêm trang.');
            }}
            onConfirm={(uri) => {
              savePages([uri], pendingEnhancement.append);
              setPendingEnhancement(null);
              setMessage('Đã thêm trang vào bản quét.');
            }}
          />
        ) : pendingCrop ? (
          <CropScreen
            photo={pendingCrop.photo}
            onCancel={() => {
              setPendingCrop(null);
              setMessage('Đã hủy chỉnh trang.');
            }}
            onConfirm={(uri) => {
              setPendingEnhancement({ uri, append: pendingCrop.append });
              setPendingCrop(null);
              setMessage(undefined);
            }}
          />
        ) : showExport && session ? (
          <ExportPdfScreen images={session.images} onBack={() => setShowExport(false)} />
        ) : showInfo ? (
          <AboutScreen onBack={() => setShowInfo(false)} />
        ) : (
          <>
            <View style={styles.header}>
              <View style={styles.headerRow}>
                <Text accessibilityRole="header" style={styles.title}>Camera Scanner</Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={scanning}
                  onPress={() => setShowInfo(true)}
                  style={({ pressed }) => [styles.infoButton, (pressed || scanning) && styles.buttonDimmed]}
                >
                  <Text style={styles.infoLabel}>Thông tin</Text>
                </Pressable>
              </View>
              <Text style={styles.subtitle}>Quét nhiều trang trong một phiên</Text>
            </View>

            {session ? (
              <FlatList
                key={session.id}
                style={styles.pages}
                contentContainerStyle={styles.pageList}
                data={session.images}
                keyExtractor={(uri, index) => `${index}-${uri}`}
                ListHeaderComponent={
                  <View style={styles.headerRow}>
                    <Text accessibilityRole="header" style={styles.sectionTitle}>
                      Bản quét · {session.images.length} trang
                    </Text>
                    {Platform.OS === 'android' && (
                      <Pressable
                        accessibilityRole="button"
                        disabled={scanning}
                        onPress={() => setShowExport(true)}
                        style={({ pressed }) => [styles.infoButton, (pressed || scanning) && styles.buttonDimmed]}
                      >
                        <Text style={styles.infoLabel}>Xuất PDF</Text>
                      </Pressable>
                    )}
                  </View>
                }
                renderItem={({ item, index }) => <ScanPage uri={item} page={index + 1} />}
              />
            ) : (
              <View style={styles.empty}>
                <View style={styles.documentIcon} accessible={false}>
                  <View style={styles.documentLine} />
                  <View style={styles.documentLine} />
                  <View style={[styles.documentLine, styles.shortLine]} />
                </View>
                <Text style={styles.sectionTitle}>Chưa có bản quét</Text>
                <Text style={styles.emptyDescription}>
                  Đặt tài liệu trên mặt phẳng và để lộ cả bốn góc.
                </Text>
              </View>
            )}

            <View style={styles.actions}>
              {message ? (
                <Text accessibilityRole="alert" style={styles.message}>{message}</Text>
              ) : null}
              {showCameraSettings && (
                <Pressable
                  accessibilityRole="button"
                  disabled={scanning}
                  onPress={() => {
                    void Linking.openSettings().catch(() => {
                      setMessage('Không thể mở Cài đặt. Hãy bật quyền Camera trong cài đặt ứng dụng.');
                    });
                  }}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.infoLabel}>Mở Cài đặt</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: scanning, busy: scanning }}
                disabled={scanning}
                onPress={() => void scanPages('scan')}
                style={({ pressed }) => [
                  styles.button,
                  (pressed || scanning) && styles.buttonDimmed,
                ]}
              >
                {scanning ? <ActivityIndicator color={colors.onAccent} /> : null}
                <Text style={styles.buttonText}>
                  {scanning ? 'Đang quét…' : session ? 'Quét tài liệu mới' : 'Quét tài liệu'}
                </Text>
              </Pressable>
              {Platform.OS === 'android' && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: scanning }}
                  disabled={scanning}
                  onPress={() => void scanPages('camera')}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    (pressed || scanning) && styles.buttonDimmed,
                  ]}
                >
                  <Text style={styles.infoLabel}>
                    {session ? 'Chụp thêm trang' : 'Chụp bằng camera'}
                  </Text>
                </Pressable>
              )}
            </View>
          </>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function getErrorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined;
}

function ScanPage({ uri, page }: { uri: string; page: number }) {
  const [imageUnavailable, setImageUnavailable] = useState(false);

  return (
    <View style={styles.page}>
      <Text style={styles.pageLabel}>Trang {page}</Text>
      {imageUnavailable ? (
        <Text style={styles.message}>Không thể mở ảnh trang này.</Text>
      ) : (
        <Image
          accessibilityLabel={`Ảnh đã quét của trang ${page}`}
          onError={() => setImageUnavailable(true)}
          resizeMode="contain"
          source={{ uri }}
          style={styles.pageImage}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 24, paddingVertical: 20, gap: 5 },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  infoButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.accentSoft, borderRadius: 10, paddingHorizontal: 12 },
  infoLabel: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  secondaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  title: { flexShrink: 1, fontSize: 30, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted },
  empty: { flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 12 },
  documentIcon: {
    width: 52,
    height: 64,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 11,
    justifyContent: 'center',
    gap: 6,
  },
  documentLine: { height: 2, backgroundColor: colors.accent, borderRadius: 1 },
  shortLine: { width: '60%' },
  sectionTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  emptyDescription: { color: colors.muted, textAlign: 'center', fontSize: 15, lineHeight: 22 },
  pages: { flex: 1 },
  pageList: { gap: 12, paddingHorizontal: 24, paddingBottom: 16 },
  page: { padding: 12, borderRadius: 14, gap: 8, backgroundColor: colors.surface },
  pageLabel: { fontSize: 14, fontWeight: '700', color: colors.muted },
  pageImage: { width: '100%', aspectRatio: 3 / 4, backgroundColor: colors.field },
  actions: {
    gap: 12,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  message: { fontSize: 14, lineHeight: 20, color: colors.muted },
  button: {
    minHeight: 52,
    padding: 12,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.accent,
  },
  buttonDimmed: { opacity: 0.75 },
  buttonText: { color: colors.onAccent, fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
