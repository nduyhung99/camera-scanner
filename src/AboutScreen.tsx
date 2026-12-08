import Ionicons from '@expo/vector-icons/Ionicons';
import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import { useState, type ComponentProps } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import manifest from '../app.json';
import project from '../package.json';

const repository = 'https://github.com/nduyhung99/camera-scanner';
const apkRelease = `${repository}/releases/tag/android-apk`;
const apkUrl = `${repository}/releases/download/android-apk/camera-scanner.apk`;
const androidWorkflow = `${repository}/actions/workflows/build-android.yml`;
const iosWorkflow = `${repository}/actions/workflows/build-ios.yml`;

export const aboutBackground = '#F2F5FC';

const colors = {
  surface: '#FFFFFF',
  field: '#F3F6FC',
  text: '#142137',
  muted: '#52627B',
  border: '#E0E6F0',
  accent: '#2258ED',
  accentSoft: '#EAF0FD',
};

type IconName = ComponentProps<typeof Ionicons>['name'];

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
  const platform = Platform.OS === 'android' ? 'Android' : Platform.OS === 'ios' ? 'iOS' : Platform.OS;
  const expoSdk = project.dependencies.expo.replace(/^\D*(\d+).*$/, '$1');
  const facts = [
    { label: 'Phiên bản', value: version },
    { label: 'Nền tảng', value: platform },
    ...(build ? [{ label: 'Số bản dựng', value: build }] : []),
    { label: 'Expo SDK', value: expoSdk },
  ];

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
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Ionicons name="information-circle-outline" size={25} color={colors.surface} />
          </View>
          <View style={styles.headerCopy}>
            <Text accessibilityRole="header" style={styles.title}>Thông tin</Text>
            <Text style={styles.body}>Phiên bản và bản cài đặt</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Camera Scanner</Text>
          <Text style={styles.body}>Quét tài liệu bằng camera và xem lại từng trang trên thiết bị.</Text>

          <View style={styles.factList}>
            {facts.map(({ label, value }) => (
              <View key={label} style={styles.fact}>
                <Text style={styles.body}>{label}</Text>
                <Text selectable style={styles.factValue}>{value}</Text>
              </View>
            ))}
          </View>

          <Action icon="logo-github" label="Mã nguồn trên GitHub" onPress={() => void open(repository)} />
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Bản cài đặt</Text>
          <Text style={styles.body}>
            Các nút tạo bản cài mở GitHub Actions. Chọn Run workflow để build, sau đó lấy liên kết trong Summary.
          </Text>

          <View style={styles.installer}>
            <View style={styles.platform}>
              <Ionicons name="logo-android" size={21} color={colors.accent} />
              <Text accessibilityRole="header" style={styles.platformName}>Android</Text>
            </View>
            <Text style={styles.body}>Tạo APK đã ký để tải và chia sẻ.</Text>
            <Action icon="build-outline" primary label="Tạo bản cài Android" onPress={() => void open(androidWorkflow)} />
            <View style={styles.actions}>
              <View style={styles.actionCell}>
                <Action icon="download-outline" label="Tải APK" onPress={() => void open(apkUrl)} />
              </View>
              <View style={styles.actionCell}>
                <Action icon="copy-outline" label="Sao chép liên kết" onPress={() => void copy(apkUrl)} />
              </View>
            </View>
            <Pressable
              accessibilityRole="link"
              onPress={() => void open(apkRelease)}
              style={({ pressed }) => [styles.releaseLink, pressed && styles.pressed]}
            >
              <Text style={styles.releaseLabel}>Trang phát hành APK</Text>
              <Ionicons name="open-outline" size={14} color={colors.accent} />
            </Pressable>
          </View>

          <View style={styles.installer}>
            <View style={styles.platform}>
              <Ionicons name="logo-apple" size={21} color={colors.accent} />
              <Text accessibilityRole="header" style={styles.platformName}>iOS</Text>
            </View>
            <Text style={styles.body}>
              Cài thử trên iPhone đã đăng ký hoặc tạo tệp IPA để gửi lên TestFlight.
            </Text>
            <Action icon="build-outline" primary label="Tạo bản cài iOS" onPress={() => void open(iosWorkflow)} />
            {iosInstallUrl && (
              <View style={styles.actions}>
                <View style={styles.actionCell}>
                  <Action icon="download-outline" label="Mở bản cài iOS" onPress={() => void open(iosInstallUrl)} />
                </View>
                <View style={styles.actionCell}>
                  <Action icon="copy-outline" label="Sao chép liên kết" onPress={() => void copy(iosInstallUrl)} />
                </View>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {message ? (
        <Text accessibilityRole="alert" style={styles.status}>{message}</Text>
      ) : null}

      <SafeAreaView edges={['bottom']} style={styles.navigation} accessibilityRole="tablist">
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: false }}
          onPress={onBack}
          style={({ pressed }) => [styles.navigationItem, pressed && styles.pressed]}
        >
          <View style={styles.navigationIcon}>
            <Ionicons name="scan-outline" size={20} color={colors.muted} />
          </View>
          <Text style={styles.navigationLabel}>Quét tài liệu</Text>
        </Pressable>
        <View accessible accessibilityRole="tab" accessibilityState={{ selected: true }} style={styles.navigationItem}>
          <View style={[styles.navigationIcon, styles.selectedIcon]}>
            <Ionicons name="information-circle" size={20} color={colors.accent} />
          </View>
          <Text style={[styles.navigationLabel, styles.selectedLabel]}>Thông tin</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  primary = false,
}: {
  icon: IconName;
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
      <Ionicons name={icon} size={17} color={primary ? colors.surface : colors.accent} />
      <Text style={[styles.actionLabel, primary && styles.primaryLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: aboutBackground },
  content: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 22, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 3 },
  headerIcon: {
    width: 43,
    height: 43,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, gap: 1 },
  title: { color: colors.text, fontSize: 25, fontWeight: '800' },
  heading: { color: colors.text, fontSize: 22, fontWeight: '800' },
  body: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 13,
    padding: 14,
    gap: 10,
  },
  factList: {
    borderColor: colors.border,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: 9,
    gap: 7,
  },
  fact: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 10 },
  factValue: { color: colors.text, fontSize: 15, fontWeight: '700' },
  installer: {
    backgroundColor: colors.field,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 9,
    padding: 10,
    gap: 8,
  },
  platform: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  platformName: { color: colors.text, fontSize: 18, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionCell: { flexGrow: 1, flexBasis: 'auto', maxWidth: '100%' },
  action: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.accentSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryAction: { backgroundColor: colors.accent },
  pressed: { opacity: 0.75 },
  actionLabel: { color: colors.accent, fontSize: 15, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  primaryLabel: { color: colors.surface },
  releaseLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5 },
  releaseLabel: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  navigation: { flexDirection: 'row', backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1 },
  navigationItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, padding: 6, minHeight: 54 },
  navigationIcon: { width: 48, minHeight: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  selectedIcon: { backgroundColor: colors.accentSoft },
  navigationLabel: { color: colors.muted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  selectedLabel: { color: colors.accent },
  status: { backgroundColor: colors.accentSoft, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 15 },
});
