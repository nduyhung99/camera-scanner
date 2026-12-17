import { requireOptionalNativeModule } from 'expo';
import { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';

export type DriveAccount = { id: string; email: string };
export type SyncKind = 'folder' | 'document';
export type SyncRevision = { id: string; family: string; parent: string | null; kind: SyncKind };

export interface SyncRemote {
  list(): Promise<SyncRevision[]>;
  find(id: string): Promise<SyncRevision | null>;
  allocate(): Promise<string>;
  upload(revision: SyncRevision, file: File): Promise<void>;
  download(id: string, file: File): Promise<void>;
}

const native = requireOptionalNativeModule<{
  chooseDriveAccount(email: string | null): Promise<string | null>;
  authorizeDrive(email: string | null): Promise<string | null>;
  clearDriveToken(token: string): Promise<void>;
  driveFingerprint(value: string): Promise<string>;
}>('CameraDocumentScanner');

const api = 'https://www.googleapis.com/drive/v3';
const uploadApi = 'https://www.googleapis.com/upload/drive/v3/files';
const protocol = 'camera-scanner-sync-v1';
const fields = 'id,appProperties';
const mimeType = 'application/octet-stream';

export class DriveHttpError extends Error {
  constructor(readonly status: number, readonly reason?: 'api-disabled' | 'scope-required') {
    super(`Drive HTTP ${status}`);
  }
}

async function driveResponseError(response: Response) {
  const body = await response.json().catch(() => null);
  const details: unknown = body?.error?.details;
  const reasons = Array.isArray(details) ? details.map((detail) => detail?.reason) : [];
  reasons.push(body?.error?.errors?.[0]?.reason);
  const reason = reasons.some((value) => value === 'SERVICE_DISABLED' || value === 'accessNotConfigured')
    ? 'api-disabled'
    : reasons.some((value) => value === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' || value === 'insufficientPermissions')
      ? 'scope-required'
      : undefined;
  return new DriveHttpError(response.status, reason);
}

export function driveFingerprint(value: unknown) {
  return native!.driveFingerprint(JSON.stringify(value));
}

export function chooseDriveAccount(email?: string) {
  if (!native) throw new Error('Google account selection is unavailable');
  return native.chooseDriveAccount(email ?? null);
}

function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);
}

function parseRevision({ id, appProperties: p }: {
  id?: unknown;
  appProperties?: Record<string, unknown>;
}): SyncRevision {
  if (!validId(id) || p?.protocol !== protocol || !validId(p.family) ||
    (p.parent !== 'root' && !validId(p.parent)) || (p.kind !== 'folder' && p.kind !== 'document')) {
    throw new Error('Invalid Drive revision');
  }
  const parent = p.parent === 'root' ? null : p.parent;
  if ((parent === null) !== (id === p.family) || parent === id) throw new Error('Invalid revision ancestry');
  return { id, family: p.family, kind: p.kind, parent };
}

export async function authorizeDrive(email?: string) {
  if (!native) throw new Error('Drive authorization is unavailable');
  const token = await native.authorizeDrive(email ?? null);
  if (!token) {
    // A previous Android build could resolve without a token instead of returning a Google status.
    throw Object.assign(new Error('Missing Google authorization result'), { code: 'ERR_DRIVE_AUTH_NO_RESULT' });
  }
  const headers = { Authorization: `Bearer ${token}` };

  async function request(url: string, options?: { method: string; body: string; headers: Record<string, string> }, allowMissing = false) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch(url, { ...options, headers: { ...headers, ...options?.headers }, signal: controller.signal });
      if (!response.ok && !(allowMissing && response.status === 404)) throw await driveResponseError(response);
      return response;
    } finally {
      clearTimeout(timeout);
    }
  }

  const remote: SyncRemote = {
    async list() {
      const revisions: SyncRevision[] = [];
      let cursor = '';
      do {
        const params = new URLSearchParams({
          spaces: 'appDataFolder',
          q: `trashed = false and appProperties has { key='protocol' and value='${protocol}' }`,
          fields: `nextPageToken,files(${fields})`,
          pageSize: '1000',
        });
        if (cursor) params.set('pageToken', cursor);
        const response = await request(`${api}/files?${params}`);
        const page = await response.json();
        for (const file of page.files ?? []) revisions.push(parseRevision(file));
        cursor = page.nextPageToken ?? '';
      } while (cursor);
      return revisions;
    },
    async find(id) {
      const response = await request(`${api}/files/${id}?fields=${fields}`, undefined, true);
      return response.status === 404 ? null : parseRevision(await response.json());
    },
    async allocate() {
      const response = await request(`${api}/files/generateIds?count=1&space=appDataFolder`);
      const { ids } = await response.json();
      const id: unknown = ids?.[0];
      if (!validId(id)) throw new Error('Drive did not allocate an identifier');
      return id;
    },
    async upload({ id, family, parent, kind }, file) {
      const response = await request(`${uploadApi}?uploadType=resumable&fields=id`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(file.size),
        },
        body: JSON.stringify({
          id, name: `${id}.camscan`, parents: ['appDataFolder'], mimeType,
          appProperties: { protocol, family, parent: parent ?? 'root', kind },
        }),
      });
      const target = response.headers.get('location');
      if (!target || new URL(target).origin !== 'https://www.googleapis.com') throw new Error('Invalid Drive upload location');
      const sent = await file.upload(target, { httpMethod: 'PUT', headers: { ...headers, 'Content-Type': mimeType } });
      if (sent.status < 200 || sent.status >= 300) throw new DriveHttpError(sent.status);
    },
    async download(id, file) {
      await File.downloadFileAsync(`${api}/files/${id}?alt=media`, file, { headers });
    },
  };

  return {
    remote,
    async account(): Promise<DriveAccount> {
      const response = await request(`${api}/about?fields=user(permissionId,emailAddress)`);
      const { user } = await response.json();
      if (typeof user?.permissionId !== 'string' || !user.permissionId ||
        typeof user.emailAddress !== 'string' || !user.emailAddress) throw new Error('Drive account is unavailable');
      return { id: user.permissionId, email: user.emailAddress };
    },
    invalidate: () => native.clearDriveToken(token),
  };
}
