import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import DocumentScanner, {
  ResponseType,
  ScanDocumentResponseStatus,
} from 'react-native-document-scanner-plugin';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

type ScanSession = {
  id: number;
  images: string[];
};

export default function App() {
  const [session, setSession] = useState<ScanSession | null>(null);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string>();
  const scanInProgress = useRef(false);
  const sessionCounter = useRef(0);

  async function scanPages() {
    if (scanInProgress.current) return;

    scanInProgress.current = true;
    setScanning(true);
    setMessage(undefined);

    try {
      const result = await DocumentScanner.scanDocument({
        responseType: ResponseType.ImageFilePath,
        croppedImageQuality: 90,
      });

      if (result.status === ScanDocumentResponseStatus.Cancel) {
        setMessage('Đã hủy phiên quét.');
        return;
      }

      if (!result.scannedImages?.length) {
        setMessage('Phiên quét chưa có trang nào. Bạn có thể thử lại.');
        return;
      }

      sessionCounter.current += 1;
      setSession({ id: sessionCounter.current, images: result.scannedImages });
    } catch (error) {
      const detail = error instanceof Error ? error.message : undefined;
      const platformHint = Platform.select({
        android: 'Hãy kiểm tra Google Play Services và thử lại.',
        ios: 'Hãy kiểm tra quyền camera trong Cài đặt và thử lại.',
      });
      setMessage(
        ['Không thể quét tài liệu.', platformHint, detail].filter(Boolean).join(' '),
      );
    } finally {
      scanInProgress.current = false;
      setScanning(false);
    }
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>Camera Scanner</Text>
          <Text style={styles.subtitle}>Quét nhiều trang trong một lần chụp</Text>
        </View>

        {session ? (
          <FlatList
            key={session.id}
            style={styles.pages}
            contentContainerStyle={styles.pageList}
            data={session.images}
            keyExtractor={(uri, index) => `${index}-${uri}`}
            ListHeaderComponent={
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Bản quét · {session.images.length} trang
              </Text>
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
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: scanning, busy: scanning }}
            disabled={scanning}
            onPress={scanPages}
            style={({ pressed }) => [
              styles.button,
              (pressed || scanning) && styles.buttonDimmed,
            ]}
          >
            {scanning ? <ActivityIndicator color="#fff" /> : null}
            <Text style={styles.buttonText}>
              {scanning ? 'Đang quét…' : session ? 'Quét tài liệu mới' : 'Quét tài liệu'}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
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
  screen: { flex: 1, backgroundColor: '#F4F6F2' },
  header: { paddingHorizontal: 24, paddingVertical: 20, gap: 5 },
  title: { fontSize: 30, fontWeight: '800', color: '#16251E' },
  subtitle: { fontSize: 15, color: '#42594E' },
  empty: { flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 12 },
  documentIcon: {
    width: 52,
    height: 64,
    borderWidth: 2,
    borderColor: '#467562',
    borderRadius: 10,
    backgroundColor: '#E0EBE2',
    paddingHorizontal: 11,
    justifyContent: 'center',
    gap: 6,
  },
  documentLine: { height: 2, backgroundColor: '#467562', borderRadius: 1 },
  shortLine: { width: '60%' },
  sectionTitle: { color: '#16251E', fontSize: 20, fontWeight: '700' },
  emptyDescription: { color: '#42594E', textAlign: 'center', fontSize: 15, lineHeight: 22 },
  pages: { flex: 1 },
  pageList: { gap: 12, paddingHorizontal: 24, paddingBottom: 16 },
  page: { padding: 12, borderRadius: 14, gap: 8, backgroundColor: '#FFFFFF' },
  pageLabel: { fontSize: 14, fontWeight: '700', color: '#42594E' },
  pageImage: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#EDF0EB' },
  actions: {
    gap: 12,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#BDC9C0',
  },
  message: { fontSize: 14, lineHeight: 20, color: '#51362C' },
  button: {
    minHeight: 52,
    padding: 12,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#1E523F',
  },
  buttonDimmed: { opacity: 0.75 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
