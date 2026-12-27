import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  SlipConfig,
  SlipDocument,
  SlipUiNotifyPayload,
  createDefaultDocument,
  syncScheduledTodosToCalendar,
  syncWithGoogleDrive,
  syncWithGoogleTasks,
} from '@slip/core';

export const SLIP_DIR = path.join(os.homedir(), '.slip');
export const DATA_PATH = path.join(SLIP_DIR, 'data.json');
export const CONFIG_PATH = path.join(SLIP_DIR, 'config.json');
export const PAGES_DIR = path.join(SLIP_DIR, 'pages');
const BRIDGE_URL = 'http://127.0.0.1:47821/notify';

function ensureDir(): void {
  fs.mkdirSync(PAGES_DIR, { recursive: true });
}

function sanitizeFilename(title: string): string {
  return title.replace(/[<>:"/\\|?*]/g, '_').trim() || 'untitled';
}

export function loadLocalDoc(): SlipDocument {
  ensureDir();
  if (!fs.existsSync(DATA_PATH)) {
    const doc = createDefaultDocument();
    saveLocalDoc(doc);
    return doc;
  }
  return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8')) as SlipDocument;
}

export function saveLocalDoc(doc: SlipDocument): void {
  ensureDir();
  fs.writeFileSync(DATA_PATH, JSON.stringify(doc, null, 2), 'utf8');
  for (const tab of doc.tabs) {
    fs.writeFileSync(path.join(PAGES_DIR, `${sanitizeFilename(tab.title)}.md`), tab.content, 'utf8');
  }
}

export function loadLocalConfig(): SlipConfig | null {
  if (!fs.existsSync(CONFIG_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as SlipConfig;
  } catch {
    return null;
  }
}

export function saveLocalConfig(cfg: SlipConfig): void {
  ensureDir();
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
}

export async function notifyDesktop(payload: SlipUiNotifyPayload): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    const res = await fetch(BRIDGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export async function runLocalGoogleSync(): Promise<{
  ok: boolean;
  summary: string;
  doc: SlipDocument;
}> {
  let doc = loadLocalDoc();
  const cfg = loadLocalConfig();
  const token = cfg?.googleDrive?.accessToken;
  if (!cfg || !token) {
    throw new Error('未检测到 Google 登录令牌，请先在 Slip 桌面端设置中登录 Google 账号。');
  }

  const driveRes = await syncWithGoogleDrive(doc, {
    accessToken: token,
    folderId: cfg.googleDrive.folderId,
    fileId: cfg.googleDrive.fileId,
  });
  doc = driveRes.doc;
  const parts = [`Drive:${driveRes.action}`];

  if (cfg.googleDrive.syncTasks) {
    const tasksRes = await syncWithGoogleTasks(doc, token);
    doc = tasksRes.doc;
    parts.push(`Tasks(+${tasksRes.summary.pushedToTasks}/↓${tasksRes.summary.pulledFromTasks})`);
  }

  if (cfg.googleDrive.syncCalendar) {
    const calRes = await syncScheduledTodosToCalendar(doc, token, cfg.googleDrive.calendarId || 'primary');
    doc = calRes.doc;
    parts.push(`Calendar(+${calRes.summary.eventsCreated}/↓${calRes.summary.eventsPulled})`);
  }

  saveLocalDoc(doc);
  cfg.googleDrive.folderId = driveRes.folderId;
  cfg.googleDrive.fileId = driveRes.fileId;
  cfg.googleDrive.lastSyncedAt = driveRes.syncedAt;
  saveLocalConfig(cfg);

  await notifyDesktop({ reason: 'cli-sync', message: `已同步 · ${parts.join(' ')}` });
  return { ok: true, summary: parts.join(' · '), doc };
}
