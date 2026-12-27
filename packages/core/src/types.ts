export type ThemeId = 'modern-glass' | 'warm-paper' | 'midnight-slate';

export interface SlipTab {
  id: string;
  title: string;
  content: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface SlipDocument {
  version: number;
  updatedAt: string;
  activeTabId: string;
  tabs: SlipTab[];
}

export interface TodoItem {
  tabId: string;
  tabTitle: string;
  lineIndex: number;
  text: string;
  checked: boolean;
  rawLine: string;
}

export interface SearchMatch {
  tabId: string;
  tabTitle: string;
  lineIndex: number;
  line: string;
  isTodo: boolean;
  checked?: boolean;
}

export type BatchItemType = 'todo' | 'note';

export interface BatchWriteItem {
  tab?: string; // tab id or title; defaults to active tab or first tab
  createTabIfMissing?: boolean;
  type: BatchItemType;
  text: string;
  checked?: boolean;
}

export interface BatchWriteResult {
  addedCount: number;
  touchedTabs: string[];
  createdTabs: string[];
}

export interface ArchiveResult {
  archivedCount: number;
  archiveTabId: string;
  archiveTabTitle: string;
}

export interface SlipUiNotifyPayload {
  reason: string;
  expand?: boolean;
  highlight?: boolean;
  activeTabId?: string;
  message?: string;
}

export interface SlipConfig {
  theme: ThemeId;
  alwaysOnTop: boolean;
  launchAtStartup: boolean;
  rolledUp: boolean;
  windowBounds?: {
    x?: number;
    y?: number;
    width: number;
    height: number;
  };
  googleDrive: {
    clientId: string;
    accessToken?: string;
    refreshToken?: string;
    tokenExpiresAt?: number;
    userEmail?: string;
    folderId?: string;
    fileId?: string;
    lastSyncedAt?: string;
    syncTasks?: boolean;
    syncCalendar?: boolean;
    calendarId?: string;
  };
}
