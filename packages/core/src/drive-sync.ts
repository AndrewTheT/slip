import { SlipDocument } from './types.js';
import { mergeDocuments } from './operations.js';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const SLIP_FOLDER_NAME = 'Slip';
const SLIP_DATA_FILE = 'slip-data.json';

export interface DriveSyncAuth {
  accessToken: string;
}

export interface DriveSyncResult {
  doc: SlipDocument;
  folderId: string;
  fileId: string;
  syncedAt: string;
  action: 'created' | 'merged-and-pushed' | 'pulled' | 'up-to-date';
}

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Drive API error (${res.status}): ${text || res.statusText}`);
  }
  return res;
}

export async function findOrCreateSlipFolder(accessToken: string, cachedFolderId?: string): Promise<string> {
  if (cachedFolderId) {
    try {
      const check = await driveFetch(
        `${DRIVE_API}/files/${encodeURIComponent(cachedFolderId)}?fields=id,trashed`,
        accessToken
      );
      const data = (await check.json()) as { id?: string; trashed?: boolean };
      if (data.id && !data.trashed) return data.id;
    } catch {
      // Fallback to search
    }
  }

  const q = `name='${SLIP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchRes = await driveFetch(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive`,
    accessToken
  );
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API}/files?fields=id`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: SLIP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function findSlipDataFile(accessToken: string, folderId: string, cachedFileId?: string): Promise<string | null> {
  if (cachedFileId) {
    try {
      const check = await driveFetch(
        `${DRIVE_API}/files/${encodeURIComponent(cachedFileId)}?fields=id,trashed`,
        accessToken
      );
      const data = (await check.json()) as { id?: string; trashed?: boolean };
      if (data.id && !data.trashed) return data.id;
    } catch {
      // Fallback to search
    }
  }

  const q = `name='${SLIP_DATA_FILE}' and '${folderId}' in parents and trashed=false`;
  const searchRes = await driveFetch(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&spaces=drive`,
    accessToken
  );
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  return searchData.files?.[0]?.id ?? null;
}

async function uploadJsonMultipart(
  accessToken: string,
  metadata: Record<string, unknown>,
  content: string,
  fileId?: string
): Promise<string> {
  const boundary = `slip_boundary_${Date.now().toString(36)}`;
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const url = fileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`;

  const res = await driveFetch(url, accessToken, {
    method: fileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function syncWithGoogleDrive(
  localDoc: SlipDocument,
  options: {
    accessToken: string;
    folderId?: string;
    fileId?: string;
  }
): Promise<DriveSyncResult> {
  const { accessToken } = options;
  const folderId = await findOrCreateSlipFolder(accessToken, options.folderId);
  const existingFileId = await findSlipDataFile(accessToken, folderId, options.fileId);
  const syncedAt = new Date().toISOString();

  if (!existingFileId) {
    const fileId = await uploadJsonMultipart(
      accessToken,
      {
        name: SLIP_DATA_FILE,
        parents: [folderId],
        mimeType: 'application/json',
      },
      JSON.stringify(localDoc, null, 2)
    );
    return {
      doc: localDoc,
      folderId,
      fileId,
      syncedAt,
      action: 'created',
    };
  }

  const downloadRes = await driveFetch(
    `${DRIVE_API}/files/${encodeURIComponent(existingFileId)}?alt=media`,
    accessToken
  );
  const remoteDoc = (await downloadRes.json()) as SlipDocument;
  const merged = mergeDocuments(localDoc, remoteDoc);

  const remoteSerialized = JSON.stringify(remoteDoc);
  const mergedSerialized = JSON.stringify(merged);

  if (remoteSerialized === mergedSerialized) {
    const localSerialized = JSON.stringify(localDoc);
    return {
      doc: merged,
      folderId,
      fileId: existingFileId,
      syncedAt,
      action: localSerialized === mergedSerialized ? 'up-to-date' : 'pulled',
    };
  }

  await uploadJsonMultipart(
    accessToken,
    { name: SLIP_DATA_FILE, mimeType: 'application/json' },
    JSON.stringify(merged, null, 2),
    existingFileId
  );

  return {
    doc: merged,
    folderId,
    fileId: existingFileId,
    syncedAt,
    action: 'merged-and-pushed',
  };
}
