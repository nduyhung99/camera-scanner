import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import manifest from '../app.json';

const repository = 'https://github.com/nduyhung99/camera-scanner';
const apkRelease = `${repository}/releases/tag/android-apk`;
const apkUrl = `${repository}/releases/download/android-apk/camera-scanner.apk`;
const androidWorkflow = `${repository}/actions/workflows/build-android.yml`;
const iosWorkflow = `${repository}/actions/workflows/build-ios.yml`;

function publicLink(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const iosInstallUrl = publicLink(process.env.EXPO_PUBLIC_IOS_INSTALL_URL);

export default function AboutScreen({ onBack }: { onBack: () => void }) {
  const [message, setMessage] = useState('');
  const version = Application.nativeApplicationVersion ?? manifest.expo.version;
  const build = Application.nativeBuildVersion;

  async function open(url: string) {
    setMessage('');
    try {
      await Linking.openURL(url);
    } catch {
      setMessage('Không thể mở liên kết. Vui lòng thử lại.');
    }
  }

  async function copy(url: string) {
    try {
      const copied = await Clipboard.setStringAsync(url);
      setMessage(copied ? 'Đã sao chép liên kết.' : 'Không thể sao chép liên kết.');
    } catch {
      setMessage('Không thể sao chép liên kết.');
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Action label="Quay lại" onPress={onBack} />
        <Text accessibilityRole="header" style={styles.title}>Thông tin</Text>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Camera Scanner</Text>
          <Text style={styles.body}>Phiên bản {version}{build ? ` · Bản dựng ${build}` : ''}</Text>
          <Action label="Mã nguồn trên GitHub" onPress={() => void open(repository)} />
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Android</Text>
          <Text style={styles.body}>
            Tạo bản cài trên GitHub Actions. Trong Run workflow, chọn eas và bật publish_apk để cập nhật APK công khai.
          </Text>
          <Action primary label="Tạo bản cài Android" onPress={() => void open(androidWorkflow)} />
          <Action label="Tải APK đã phát hành" onPress={() => void open(apkUrl)} />
          <View style={styles.actions}>
            <Action label="Sao chép link APK" onPress={() => void copy(apkUrl)} />
            <Action label="Trang phát hành APK" onPress={() => void open(apkRelease)} />
          </View>
          <Text style={styles.body}>
            Để thử nhanh, chọn github-test-apk rồi tải tệp trong Artifacts của lượt build.
          </Text>
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>iOS</Text>
          <Text style={styles.body}>
            Dùng ios-install để cài trên iPhone đã đăng ký hoặc ios-testflight để tạo bản gửi lên TestFlight.
            Link bản dựng nằm trong Summary.
          </Text>
          <Action primary label="Tạo bản cài iOS" onPress={() => void open(iosWorkflow)} />
          {iosInstallUrl && (
            <View style={styles.actions}>
              <Action label="Mở bản cài iOS" onPress={() => void open(iosInstallUrl)} />
              <Action label="Sao chép link iOS" onPress={() => void copy(iosInstallUrl)} />
            </View>
          )}
        </View>
      </ScrollView>
      {message ? (
        <Text accessibilityRole="alert" style={styles.status}>{message}</Text>
      ) : null}
    </View>
  );
}

function Action({
  label,
  onPress,
  primary = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        primary && styles.primaryAction,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.actionLabel, primary && styles.primaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  status: { paddingHorizontal: 24, paddingVertical: 12, color: '#1E523F', fontSize: 15 },
  content: { paddingHorizontal: 24, paddingVertical: 20, gap: 16 },
  title: { color: '#16251E', fontSize: 30, fontWeight: '800' },
  heading: { color: '#16251E', fontSize: 20, fontWeight: '700' },
  body: { color: '#42594E', fontSize: 15, lineHeight: 22 },
  card: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: {
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#E0EBE2',
    justifyContent: 'center',
    maxWidth: '100%',
  },
  primaryAction: { backgroundColor: '#1E523F' },
  pressed: { opacity: 0.75 },
  actionLabel: { color: '#1E523F', fontSize: 15, fontWeight: '700' },
  primaryLabel: { color: '#FFF' },
});
