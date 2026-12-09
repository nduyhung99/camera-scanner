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
import { captureDocument } from './capture';
import CropScreen from './CropScreen';
import EnhanceScreen from './EnhanceScreen';
import ExportScreen from './ExportScreen';
import { prepareDocumentPhoto, type DocumentPhoto } from './documentCrop';
import { scanDocument } from './scanner';
import { colors, radius, space, type } from './theme';
import { ActionButton, AppTabs, ScreenHeader, ui } from './ui';

const appIcon = require('../assets/icon.png');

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
      <SafeAreaView style={styles.screen}>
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
          <ExportScreen images={session.images} onBack={() => setShowExport(false)} />
        ) : showInfo ? (
          <>
            <AboutScreen />
            <AppTabs active="info" onChange={(tab) => setShowInfo(tab === 'info')} />
          </>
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
                      <Text accessibilityRole="header" style={ui.heading}>Bản quét</Text>
                      <Text style={ui.body}>{session.images.length} trang</Text>
                    </View>
                    <ActionButton label="Xuất" icon="share-outline" disabled={scanning}
                      onPress={() => setShowExport(true)} />
                  </View>
                }
                renderItem={({ item, index }) => <ScanPage uri={item} page={index + 1} />}
              />
            ) : (
              <View style={styles.empty}>
                <Image source={appIcon} style={styles.documentIcon} accessible={false} />
                <Text style={ui.heading}>Chưa có bản quét</Text>
                <Text style={styles.emptyDescription}>
                  Đặt tài liệu trên mặt phẳng và để lộ cả bốn góc.
                </Text>
              </View>
            )}

            <View style={ui.footer}>
              {message ? (
                <Text accessibilityRole="alert" style={ui.body}>{message}</Text>
              ) : null}
              {showCameraSettings ? (
                <ActionButton label="Mở Cài đặt" icon="settings-outline" disabled={scanning} onPress={() => {
                  void Linking.openSettings().catch(() => {
                    setMessage('Không thể mở Cài đặt. Hãy bật quyền Camera trong cài đặt ứng dụng.');
                  });
                }} />
              ) : null}
              <ActionButton
                primary icon="scan-outline" busy={scanning}
                label={scanning ? 'Đang quét…' : session ? 'Quét tài liệu mới' : 'Quét tài liệu'}
                onPress={() => void scanPages('scan')}
              />
              {Platform.OS === 'android' ? (
                <ActionButton icon="camera-outline" disabled={scanning}
                  label={session ? 'Chụp thêm trang' : 'Chụp bằng camera'}
                  onPress={() => void scanPages('camera')} />
              ) : null}
            </View>
            <AppTabs active="scan" disabled={scanning} onChange={(tab) => setShowInfo(tab === 'info')} />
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
    <View style={ui.card}>
      <Text style={styles.pageLabel}>Trang {page}</Text>
      {imageUnavailable ? (
        <Text style={ui.body}>Không thể mở ảnh trang này.</Text>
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
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  empty: { flex: 1, padding: space.xl, alignItems: 'center', justifyContent: 'center', gap: space.md },
  documentIcon: { width: 92, height: 92, borderRadius: radius.xl },
  emptyDescription: { color: colors.muted, textAlign: 'center', fontSize: type.body, lineHeight: 22 },
  pages: { flex: 1 },
  pageList: { gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.lg },
  pageLabel: { fontSize: type.caption, fontWeight: '700', color: colors.text },
  pageImage: { width: '100%', aspectRatio: 3 / 4, backgroundColor: colors.field, borderRadius: radius.sm },
});
