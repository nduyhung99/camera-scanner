import Ionicons from '@expo/vector-icons/Ionicons';
import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useScrollMemory, type ScrollViewRef } from './ScrollMemory';
import manifest from '../app.json';
import project from '../package.json';
import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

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

export default function AboutScreen() {
  const scroll = useScrollMemory<ScrollViewRef>('about');
  const { t, colors } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [message, setMessage] = useState('');
  const version = Application.nativeApplicationVersion ?? manifest.expo.version;
  const build = Application.nativeBuildVersion;
  const platform = Platform.OS === 'android' ? 'Android' : Platform.OS === 'ios' ? 'iOS' : Platform.OS;
  const expoSdk = project.dependencies.expo.replace(/^\D*(\d+).*$/, '$1');
  const facts = [
    { label: t('Phiên bản'), value: version },
    { label: t('Nền tảng'), value: platform },
    ...(build ? [{ label: t('Số bản dựng'), value: build }] : []),
    { label: 'Expo SDK', value: expoSdk },
  ];

  async function open(url: string) {
    setMessage('');
    try {
      await Linking.openURL(url);
    } catch {
      setMessage(t('Không thể mở liên kết. Vui lòng thử lại.'));
    }
  }

  async function copy(url: string) {
    try {
      const copied = await Clipboard.setStringAsync(url);
      setMessage(copied ? t('Đã sao chép liên kết.') : t('Không thể sao chép liên kết.'));
    } catch {
      setMessage(t('Không thể sao chép liên kết.'));
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Thông tin')} subtitle={t('Phiên bản và bản cài đặt')} icon="information-circle-outline" />
      <ScrollView {...scroll} contentContainerStyle={styles.content}>
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>Camera Scanner</Text>
          <Text style={ui.body}>{t('Quét tài liệu bằng camera và xem lại từng trang trên thiết bị.')}</Text>

          <View style={styles.factList}>
            {facts.map(({ label, value }) => (
              <View key={label} style={styles.fact}>
                <Text style={ui.body}>{label}</Text>
                <Text selectable style={styles.factValue}>{value}</Text>
              </View>
            ))}
          </View>

          <ActionButton icon="logo-github" label={t('Mã nguồn trên GitHub')} onPress={() => void open(repository)} />
        </View>

        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>{t('Bản cài đặt')}</Text>
          <Text style={ui.body}>{t('Các nút tạo bản cài mở GitHub Actions. Chọn Run workflow để build, sau đó lấy liên kết trong Summary.')}</Text>

          <View style={styles.installer}>
            <View style={styles.platform}>
              <Ionicons name="logo-android" size={21} color={colors.accent} />
              <Text accessibilityRole="header" style={styles.platformName}>Android</Text>
            </View>
            <Text style={ui.body}>{t('Tạo APK đã ký để tải và chia sẻ.')}</Text>
            <ActionButton icon="build-outline" primary label={t('Tạo bản cài Android')} onPress={() => void open(androidWorkflow)} />
            <View style={styles.actions}>
              <View style={styles.actionCell}>
                <ActionButton icon="download-outline" label={t('Tải APK')} onPress={() => void open(apkUrl)} />
              </View>
              <View style={styles.actionCell}>
                <ActionButton icon="copy-outline" label={t('Sao chép liên kết')} onPress={() => void copy(apkUrl)} />
              </View>
            </View>
            <Pressable
              accessibilityRole="link"
              onPress={() => void open(apkRelease)}
              style={({ pressed }) => [styles.releaseLink, pressed && styles.pressed]}
            >
              <Text style={styles.releaseLabel}>{t('Trang phát hành APK')}</Text>
              <Ionicons name="open-outline" size={14} color={colors.accent} />
            </Pressable>
          </View>

          <View style={styles.installer}>
            <View style={styles.platform}>
              <Ionicons name="logo-apple" size={21} color={colors.accent} />
              <Text accessibilityRole="header" style={styles.platformName}>iOS</Text>
            </View>
            <Text style={ui.body}>{t('Cài thử trên iPhone đã đăng ký hoặc tạo tệp IPA để gửi lên TestFlight.')}</Text>
            <ActionButton icon="build-outline" primary label={t('Tạo bản cài iOS')} onPress={() => void open(iosWorkflow)} />
            {iosInstallUrl && (
              <View style={styles.actions}>
                <View style={styles.actionCell}>
                  <ActionButton icon="download-outline" label={t('Mở bản cài iOS')} onPress={() => void open(iosInstallUrl)} />
                </View>
                <View style={styles.actionCell}>
                  <ActionButton icon="copy-outline" label={t('Sao chép liên kết')} onPress={() => void copy(iosInstallUrl)} />
                </View>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {message ? (
        <Text accessibilityRole="alert" style={styles.status}>{message}</Text>
      ) : null}

    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.lg },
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
    borderRadius: radius.md,
    padding: space.md,
    gap: space.sm,
  },
  platform: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  platformName: { color: colors.text, fontSize: 18, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionCell: { flexGrow: 1, flexBasis: 'auto', maxWidth: '100%' },
  pressed: { opacity: 0.75 },
  releaseLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5 },
  releaseLabel: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  status: { backgroundColor: colors.accentSoft, paddingHorizontal: 16, paddingVertical: 10, color: colors.text, fontSize: 15 },
});
