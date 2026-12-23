import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAppearance, useStyles } from './AppearanceProvider';
import AppearanceSettings from './AppearanceSettings';
import CameraSettingsScreen from './CameraSettingsScreen';
import DriveSettings from './DriveSettings';
import LauncherIconSettings from './LauncherIconSettings';
import LauncherShortcutSettings from './LauncherShortcutSettings';
import { space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

export type BackupAction = 'export' | 'import';
export type BackupNotice = { message: string; error?: boolean };

export default function SettingsScreen({ backupAction, backupNotice, onBackup, busy, runExclusive, onLibraryChanged }: {
  backupAction?: BackupAction;
  backupNotice?: BackupNotice;
  onBackup: (action: BackupAction) => void;
  busy: boolean;
  runExclusive: (operation: () => Promise<void>) => Promise<void>;
  onLibraryChanged: () => void;
}) {
  const { t } = useAppearance();
  const ui = useUiStyles();
  const styles = useStyles(createStyles);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Cài đặt')} subtitle={t('Giao diện, camera và dữ liệu')} icon="settings-outline" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppearanceSettings disabled={busy} />
        {Platform.OS === 'android' || Platform.OS === 'ios' ? <LauncherIconSettings disabled={busy} /> : null}
        {Platform.OS === 'android' ? <LauncherShortcutSettings disabled={busy} /> : null}
        {Platform.OS === 'android' || Platform.OS === 'ios' ? (
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.heading}>{t('Sao lưu và khôi phục')}</Text>
            <Text style={ui.body}>{t('Lưu tài liệu và thư mục vào một tệp .camscan để chuyển sang thiết bị khác. Khi khôi phục, tài liệu được thêm vào thư viện dưới dạng bản sao.')}</Text>
            <ActionButton label={t('Tạo bản sao lưu')} icon="archive-outline" primary
              busy={backupAction === 'export'} disabled={busy} onPress={() => onBackup('export')} />
            <ActionButton label={t('Khôi phục từ tệp')} icon="download-outline"
              busy={backupAction === 'import'} disabled={busy} onPress={() => onBackup('import')} />
            {backupNotice ? (
              <Text accessibilityRole={backupNotice.error ? 'alert' : undefined} accessibilityLiveRegion="polite"
                style={backupNotice.error ? styles.error : ui.body}>{backupNotice.message}</Text>
            ) : null}
          </View>
        ) : null}
        {Platform.OS === 'android' ? (
          <DriveSettings disabled={busy} runExclusive={runExclusive} onLibraryChanged={onLibraryChanged} />
        ) : null}
        {Platform.OS === 'android' ? <CameraSettingsScreen /> : null}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.md },
  error: { color: colors.error, fontSize: type.body },
});
