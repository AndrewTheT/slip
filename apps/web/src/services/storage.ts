import {
  SlipConfig,
  SlipDocument,
  SlipUiNotifyPayload,
  createDefaultDocument,
  syncScheduledTodosToCalendar,
  syncWithGoogleDrive,
  syncWithGoogleTasks,
} from '@slip/core';

export interface SlipDesktopBridge {
  isDesktop: true;
  loadDocument: () => Promise<SlipDocument>;
  saveDocument: (doc: SlipDocument) => Promise<void>;
  loadConfig: () => Promise<SlipConfig>;
  saveConfig: (config: SlipConfig) => Promise<void>;
  setRolledUp: (rolled: boolean) => Promise<void>;
  setAlwaysOnTop: (pinned: boolean) => Promise<void>;
  setLaunchAtStartup: (enabled: boolean) => Promise<void>;
  minimizeToTray: () => Promise<void>;
  startGoogleOAuth: (clientId: string, scopes: string[]) => Promise<{
    accessToken: string;
    expiresIn: number;
    userEmail?: string;
  }>;
  onExternalUpdate: (cb: (payload: { doc: SlipDocument; notify?: SlipUiNotifyPayload }) => void) => () => void;
}

declare global {
  interface Window {
    slipDesktop?: SlipDesktopBridge;
  }
}

const DOC_STORAGE_KEY = 'slip_document_v1';
const CONFIG_STORAGE_KEY = 'slip_config_v1';

export const DEFAULT_CONFIG: SlipConfig = {
  theme: 'modern-glass',
  alwaysOnTop: false,
  launchAtStartup: true,
  rolledUp: false,
  googleDrive: {
    clientId: '',
    syncTasks: false,
    syncCalendar: false,
    calendarId: 'primary',
  },
};

export function isDesktopEnv(): boolean {
  return Boolean(window.slipDesktop?.isDesktop);
}

export async function loadDocument(): Promise<SlipDocument> {
  if (window.slipDesktop) {
    return window.slipDesktop.loadDocument();
  }
  try {
    const raw = localStorage.getItem(DOC_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as SlipDocument;
  } catch {
    // ignore corrupt localStorage
  }
  return createDefaultDocument();
}

export async function saveDocument(doc: SlipDocument): Promise<void> {
  if (window.slipDesktop) {
    await window.slipDesktop.saveDocument(doc);
    return;
  }
  localStorage.setItem(DOC_STORAGE_KEY, JSON.stringify(doc));
}

export async function loadConfig(): Promise<SlipConfig> {
  if (window.slipDesktop) {
    return window.slipDesktop.loadConfig();
  }
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SlipConfig>;
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        googleDrive: {
          ...DEFAULT_CONFIG.googleDrive,
          ...(parsed.googleDrive ?? {}),
        },
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_CONFIG };
}

export async function saveConfig(config: SlipConfig): Promise<void> {
  if (window.slipDesktop) {
    await window.slipDesktop.saveConfig(config);
    return;
  }
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
}

export function buildGoogleScopes(config: SlipConfig): string[] {
  const scopes = [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/userinfo.email',
  ];
  if (config.googleDrive.syncTasks) {
    scopes.push('https://www.googleapis.com/auth/tasks');
  }
  if (config.googleDrive.syncCalendar) {
    scopes.push('https://www.googleapis.com/auth/calendar.events');
  }
  return scopes;
}

export async function signInWithGoogle(config: SlipConfig): Promise<SlipConfig> {
  const clientId = config.googleDrive.clientId.trim();
  if (!clientId) {
    throw new Error('请先填写 Google OAuth Client ID');
  }
  const scopes = buildGoogleScopes(config);

  if (window.slipDesktop) {
    const tokenRes = await window.slipDesktop.startGoogleOAuth(clientId, scopes);
    const updated: SlipConfig = {
      ...config,
      googleDrive: {
        ...config.googleDrive,
        accessToken: tokenRes.accessToken,
        tokenExpiresAt: Date.now() + tokenRes.expiresIn * 1000,
        userEmail: tokenRes.userEmail,
      },
    };
    await saveConfig(updated);
    return updated;
  }

  // Web / PWA OAuth flow: redirect in same tab on mobile/standalone PWA so popups are never blocked
  const redirectUri = `${window.location.origin}${window.location.pathname}`;
  const state = `slip_${Math.random().toString(36).slice(2)}`;
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('scope', scopes.join(' '));
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'consent');

  // Persist draft config (clientId, syncTasks, syncCalendar) before redirecting
  await saveConfig(config);
  window.location.href = authUrl.toString();
  // Return current config while browser navigates away
  return config;
}

export async function consumeWebOAuthCallbackIfPresent(
  config: SlipConfig
): Promise<SlipConfig | null> {
  if (window.slipDesktop) return null;
  if (!window.location.hash || !window.location.hash.includes('access_token=')) {
    return null;
  }
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = hashParams.get('access_token');
  const expiresIn = Number(hashParams.get('expires_in') || '3600');
  // Clean sensitive token from URL bar immediately
  window.history.replaceState(null, '', window.location.pathname + window.location.search);

  if (!accessToken) return null;

  let userEmail = config.googleDrive.userEmail;
  try {
    const infoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { email?: string };
      userEmail = info.email;
    }
  } catch {
    // optional
  }

  const updated: SlipConfig = {
    ...config,
    googleDrive: {
      ...config.googleDrive,
      accessToken,
      tokenExpiresAt: Date.now() + expiresIn * 1000,
      userEmail,
    },
  };
  await saveConfig(updated);
  return updated;
}

export async function runFullGoogleSync(
  doc: SlipDocument,
  config: SlipConfig
): Promise<{ doc: SlipDocument; config: SlipConfig; summaryText: string }> {
  const token = config.googleDrive.accessToken;
  if (!token) {
    throw new Error('尚未登录 Google 账号');
  }
  if (config.googleDrive.tokenExpiresAt && Date.now() > config.googleDrive.tokenExpiresAt - 30_000) {
    throw new Error('Google 登录令牌已过期，请在设置中重新登录');
  }

  const driveRes = await syncWithGoogleDrive(doc, {
    accessToken: token,
    folderId: config.googleDrive.folderId,
    fileId: config.googleDrive.fileId,
  });

  let currentDoc = driveRes.doc;
  const notes: string[] = [`Drive: ${driveRes.action}`];

  if (config.googleDrive.syncTasks) {
    const tasksRes = await syncWithGoogleTasks(currentDoc, token);
    currentDoc = tasksRes.doc;
    notes.push(`Tasks(+${tasksRes.summary.pushedToTasks}/↓${tasksRes.summary.pulledFromTasks})`);
  }

  if (config.googleDrive.syncCalendar) {
    const calRes = await syncScheduledTodosToCalendar(
      currentDoc,
      token,
      config.googleDrive.calendarId || 'primary'
    );
    currentDoc = calRes.doc;
    notes.push(`Calendar(+${calRes.summary.eventsCreated}/↓${calRes.summary.eventsPulled})`);
  }

  const updatedConfig: SlipConfig = {
    ...config,
    googleDrive: {
      ...config.googleDrive,
      folderId: driveRes.folderId,
      fileId: driveRes.fileId,
      lastSyncedAt: driveRes.syncedAt,
    },
  };

  await saveDocument(currentDoc);
  await saveConfig(updatedConfig);

  return {
    doc: currentDoc,
    config: updatedConfig,
    summaryText: notes.join(' · '),
  };
}
