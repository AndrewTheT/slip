import { contextBridge, ipcRenderer } from 'electron';
import type { SlipConfig, SlipDocument, SlipUiNotifyPayload } from '@slip/core';

contextBridge.exposeInMainWorld('slipDesktop', {
  isDesktop: true,
  loadDocument: (): Promise<SlipDocument> => ipcRenderer.invoke('slip:load-doc'),
  saveDocument: (doc: SlipDocument): Promise<void> => ipcRenderer.invoke('slip:save-doc', doc),
  loadConfig: (): Promise<SlipConfig> => ipcRenderer.invoke('slip:load-config'),
  saveConfig: (config: SlipConfig): Promise<void> => ipcRenderer.invoke('slip:save-config', config),
  setRolledUp: (rolled: boolean): Promise<void> => ipcRenderer.invoke('slip:set-rolled', rolled),
  setAlwaysOnTop: (pinned: boolean): Promise<void> => ipcRenderer.invoke('slip:set-pin', pinned),
  setLaunchAtStartup: (enabled: boolean): Promise<void> => ipcRenderer.invoke('slip:set-startup', enabled),
  minimizeToTray: (): Promise<void> => ipcRenderer.invoke('slip:minimize-tray'),
  startGoogleOAuth: (clientId: string, scopes: string[]) =>
    ipcRenderer.invoke('slip:google-oauth', { clientId, scopes }),
  onExternalUpdate: (cb: (payload: { doc: SlipDocument; notify?: SlipUiNotifyPayload }) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: { doc: SlipDocument; notify?: SlipUiNotifyPayload }) => {
      cb(payload);
    };
    ipcRenderer.on('slip:external-update', handler);
    return () => ipcRenderer.removeListener('slip:external-update', handler);
  },
});
