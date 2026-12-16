import preferencesStore from 'expo-sqlite/kv-store';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAppearance } from './AppearanceProvider';
import { authorizeDrive, DriveHttpError, type DriveAccount } from './driveClient';
import { syncDocumentLibrary } from './documentLibrary';
import { ActionButton, useUiStyles } from './ui';

type Connection = { account: DriveAccount; connected: boolean; lastSync?: number };
type Action = 'connect' | 'disconnect' | 'sync';
const preferenceKey = 'camera-scanner-drive-connection';

export default function DriveSettings({ disabled, runExclusive, onLibraryChanged }: {
  disabled: boolean;
  runExclusive: (operation: () => Promise<void>) => Promise<void>;
  onLibraryChanged: () => void;
}) {
  const { t, colors, preferences } = useAppearance();
  const ui = useUiStyles();
  const [connection, setConnection] = useState<Connection>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<Action>();
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    let active = true;
    preferencesStore.getItemAsync(preferenceKey).then((value) => {
      if (active && value) setConnection(JSON.parse(value) as Connection);
    }).catch(() => {
      if (active) setLoadError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function save(next: Connection) {
    await preferencesStore.setItemAsync(preferenceKey, JSON.stringify(next));
    setConnection(next);
  }

  async function run(action: Action) {
    await runExclusive(async () => {
      setBusy(action);
      setNotice(undefined);
      let session: Awaited<ReturnType<typeof authorizeDrive>> = null;
      try {
        if (action === 'disconnect' && connection) {
          await save({ ...connection, connected: false });
          return;
        }
        session = await authorizeDrive(connection?.account.email);
        if (!session) return;
        const account = await session.account();
        if (connection && connection.account.id !== account.id) {
          setNotice({ text: t('Hãy dùng tài khoản Google đã liên kết với thư viện này.'), error: true });
          return;
        }
        if (action === 'connect') {
          await save({ ...connection, account, connected: true });
          return;
        }

        const { uploaded, downloaded } = await syncDocumentLibrary(account.id, session.remote);
        await save({ account, connected: true, lastSync: Date.now() });
        setNotice({ text: uploaded || downloaded
          ? t('Đã gửi {0} và nhận {1} mục.', uploaded, downloaded)
          : t('Thư viện đã được cập nhật.') });
      } catch (error) {
        if (session && error instanceof DriveHttpError && error.status === 401) {
          // Play Services can otherwise return the same expired access token on the next attempt.
          await session.invalidate().catch(() => undefined);
        }
        setNotice({ text: action === 'connect'
          ? t('Không thể kết nối Google Drive. Hãy kiểm tra mạng và cấu hình đăng nhập.')
          : action === 'sync'
            ? t('Đồng bộ chưa hoàn tất. Hãy kiểm tra mạng và thử lại.')
            : t('Không thể ngắt kết nối. Hãy thử lại.'), error: true });
      } finally {
        if (action === 'sync') onLibraryChanged();
        setBusy(undefined);
      }
    });
  }

  const unavailable = disabled || loading || loadError || !!busy;
  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.heading}>{t('Đồng bộ Google Drive')}</Text>
      <Text style={ui.body}>{t('Bạn có thể đồng bộ thư viện với cùng tài khoản Google trên các thiết bị Android.')}</Text>
      {connection?.connected ? (
        <>
          <Text style={ui.body}>{connection.account.email}</Text>
          <Text style={ui.body}>{connection.lastSync
            ? t('Đồng bộ thành công lần cuối {0}', new Date(connection.lastSync).toLocaleString(preferences.language))
            : t('Chưa đồng bộ thư viện.')}</Text>
          <ActionButton label={t('Đồng bộ ngay')} icon="sync-outline" primary disabled={unavailable}
            busy={busy === 'sync'} onPress={() => void run('sync')} />
          <ActionButton label={t('Ngắt kết nối')} icon="unlink-outline" disabled={unavailable}
            busy={busy === 'disconnect'} onPress={() => void run('disconnect')} />
        </>
      ) : (
        <ActionButton label={t('Kết nối Google Drive')} icon="cloud-outline" primary disabled={unavailable}
          busy={busy === 'connect'} onPress={() => void run('connect')} />
      )}
      {notice || loadError ? (
        <Text accessibilityRole={notice?.error || loadError ? 'alert' : undefined} accessibilityLiveRegion="polite"
          style={[ui.body, (notice?.error || loadError) && { color: colors.error }]}>
          {notice?.text ?? t('Không thể đọc cài đặt đồng bộ. Hãy mở lại ứng dụng.')}
        </Text>
      ) : null}
    </View>
  );
}
