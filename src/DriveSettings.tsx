import preferencesStore from 'expo-sqlite/kv-store';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useAppearance } from './AppearanceProvider';
import { authorizeDrive, chooseDriveAccount, DriveHttpError, type DriveAccount } from './driveClient';
import { syncDocumentLibrary } from './documentLibrary';
import { ActionButton, useUiStyles } from './ui';

type Connection = { account: DriveAccount; connected: boolean; lastSyncByAccount: Record<string, number> };
type SavedConnection = Omit<Connection, 'lastSyncByAccount'> & {
  lastSync?: number;
  lastSyncByAccount?: Connection['lastSyncByAccount'];
};
type Action = 'connect' | 'pick' | 'disconnect' | 'sync';
const preferenceKey = 'camera-scanner-drive-connection';

function driveIssue(error: unknown, t: ReturnType<typeof useAppearance>['t']) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  if (code === 'ERR_DRIVE_AUTH_NO_RESULT' || code === 'ERR_DRIVE_AUTH_NO_TOKEN' ||
    code === 'ERR_DRIVE_AUTH_16' || code === 'ERR_DRIVE_AUTH_12501') {
    return t('Google chưa hoàn tất cấp quyền. Hãy thử lại, chọn đúng tài khoản và xác nhận quyền Drive. ({0})',
      code.replace('ERR_DRIVE_', 'DRIVE-').replaceAll('_', '-'));
  }
  if (code === 'ERR_DRIVE_AUTH_10' || code === 'ERR_DRIVE_AUTH_12500') {
    return t('Google từ chối đăng nhập. Hãy kiểm tra OAuth Android, SHA‑1 của APK và tài khoản thử nghiệm. ({0})',
      code.replace('ERR_DRIVE_AUTH_', 'DRIVE-AUTH-'));
  }
  if (code === 'ERR_DRIVE_AUTH_7') {
    return t('Google không kết nối được. Hãy kiểm tra mạng rồi thử lại. (DRIVE-AUTH-7)');
  }
  if (code === 'ERR_DRIVE_AUTH_LAUNCH' || code === 'ERR_SCAN_ACTIVITY') {
    return t('Không thể mở bước cấp quyền. Hãy kiểm tra Google Play Services rồi mở lại ứng dụng. (DRIVE-AUTH-LAUNCH)');
  }
  if (typeof code === 'string' && /^ERR_DRIVE_AUTH_-?\d+$/.test(code)) {
    return t('Google không hoàn tất đăng nhập. Hãy thử lại. ({0})', code.replace('ERR_DRIVE_AUTH_', 'DRIVE-AUTH-'));
  }
  if (error instanceof DriveHttpError) {
    if (error.reason === 'api-disabled') return t('Hãy bật Google Drive API trong dự án Google Cloud của ứng dụng. (DRIVE-API-403)');
    if (error.reason === 'scope-required') return t('Tài khoản chưa cấp quyền truy cập dữ liệu Camera Scanner trên Drive. (DRIVE-SCOPE-403)');
    if (error.status === 401) return t('Google đã từ chối phiên đăng nhập. Hãy bấm lại để kết nối. (DRIVE-HTTP-401)');
    return t('Google Drive trả về lỗi HTTP {0}. Hãy thử lại hoặc kiểm tra cấu hình Google Cloud.', error.status);
  }
}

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
      if (!active || !value) return;
      const { account, connected, lastSync, lastSyncByAccount } = JSON.parse(value) as SavedConnection;
      setConnection({
        account, connected,
        lastSyncByAccount: lastSyncByAccount ?? (lastSync ? { [account.id]: lastSync } : {}),
      });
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
      let session: Awaited<ReturnType<typeof authorizeDrive>> | undefined;
      try {
        if (action === 'disconnect' && connection) {
          await save({ ...connection, connected: false });
          return;
        }
        const email = action === 'pick'
          ? await chooseDriveAccount(connection?.account.email)
          : action === 'sync' ? connection?.account.email : undefined;
        if (action !== 'connect' && !email) return;

        session = await authorizeDrive(email ?? undefined);
        const account = await session.account();
        if ((action === 'pick' && account.email.toLowerCase() !== email?.toLowerCase()) ||
          (action === 'sync' && account.id !== connection?.account.id)) {
          setNotice({ text: t('Google trả về tài khoản khác. Hãy chọn lại tài khoản cần đồng bộ.'), error: true });
          return;
        }
        const lastSyncByAccount = connection?.lastSyncByAccount ?? {};
        if (action !== 'sync') {
          await save({ account, connected: true, lastSyncByAccount });
          return;
        }

        const { uploaded, downloaded } = await syncDocumentLibrary(account.id, session.remote);
        await save({ account, connected: true, lastSyncByAccount: { ...lastSyncByAccount, [account.id]: Date.now() } });
        setNotice({ text: uploaded || downloaded
          ? t('Đã gửi {0} và nhận {1} mục.', uploaded, downloaded)
          : t('Thư viện đã được cập nhật.') });
      } catch (error) {
        if (session && error instanceof DriveHttpError && error.status === 401) {
          // Play Services can otherwise return the same expired access token on the next attempt.
          await session.invalidate().catch(() => undefined);
        }
        const fallback = action === 'connect' || action === 'pick'
          ? t('Không thể kết nối Google Drive. Hãy kiểm tra mạng và cấu hình đăng nhập.')
          : action === 'sync'
            ? t('Đồng bộ chưa hoàn tất. Hãy kiểm tra mạng và thử lại.')
            : t('Không thể ngắt kết nối. Hãy thử lại.');
        setNotice({ text: driveIssue(error, t) ?? fallback, error: true });
      } finally {
        if (action === 'sync') onLibraryChanged();
        setBusy(undefined);
      }
    });
  }

  const unavailable = disabled || loading || loadError || !!busy;
  const lastSync = connection?.lastSyncByAccount[connection.account.id];
  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.heading}>{t('Đồng bộ Google Drive')}</Text>
      <Text style={ui.body}>{t('Bạn có thể đồng bộ thư viện với cùng tài khoản Google trên các thiết bị Android.')}</Text>
      {notice || loadError ? (
        <Text accessibilityRole={notice?.error || loadError ? 'alert' : undefined} accessibilityLiveRegion="polite"
          style={[ui.body, (notice?.error || loadError) && { color: colors.error }]}>
          {notice?.text ?? t('Không thể đọc cài đặt đồng bộ. Hãy mở lại ứng dụng.')}
        </Text>
      ) : null}
      {connection?.connected ? (
        <>
          <Text style={ui.body}>{connection.account.email}</Text>
          <Text style={ui.body}>{lastSync
            ? t('Đồng bộ thành công lần cuối {0}', new Date(lastSync).toLocaleString(preferences.language))
            : t('Chưa đồng bộ thư viện.')}</Text>
          <Text style={ui.body}>{t('Nút Đồng bộ ngay sẽ đồng bộ thư viện trên máy với tài khoản đang hiển thị.')}</Text>
          <ActionButton label={t('Đồng bộ ngay')} icon="sync-outline" primary disabled={unavailable}
            busy={busy === 'sync'} onPress={() => void run('sync')} />
          <ActionButton label={t('Đổi tài khoản Google')} icon="person-circle-outline" disabled={unavailable}
            busy={busy === 'pick'} onPress={() => void run('pick')} />
          <ActionButton label={t('Ngắt kết nối')} icon="unlink-outline" disabled={unavailable}
            busy={busy === 'disconnect'} onPress={() => void run('disconnect')} />
        </>
      ) : (
        <>
          <ActionButton label={t('Kết nối Google Drive')} icon="cloud-outline" primary disabled={unavailable}
            busy={busy === 'connect'} onPress={() => void run('connect')} />
          <ActionButton label={t('Chọn tài khoản Google')} icon="person-circle-outline" disabled={unavailable}
            busy={busy === 'pick'} onPress={() => void run('pick')} />
        </>
      )}
    </View>
  );
}
