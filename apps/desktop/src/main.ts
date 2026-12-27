import { app, BrowserWindow, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import type { SlipConfig, SlipDocument, SlipUiNotifyPayload } from '@slip/core';

const SLIP_DIR = path.join(os.homedir(), '.slip');
const DATA_PATH = path.join(SLIP_DIR, 'data.json');
const CONFIG_PATH = path.join(SLIP_DIR, 'config.json');
const PAGES_DIR = path.join(SLIP_DIR, 'pages');
const BRIDGE_PORT = 47821;
const ROLLED_HEIGHT = 46;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let bridgeServer: http.Server | null = null;
let activeOAuthServer: http.Server | null = null;
let expandedHeight = 520;
let isQuitting = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function ensureSlipDir(): void {
  fs.mkdirSync(PAGES_DIR, { recursive: true });
}

function defaultDoc(): SlipDocument {
  const now = new Date().toISOString();
  return {
    version: 1,
    updatedAt: now,
    activeTabId: 'tab_inbox',
    tabs: [
      {
        id: 'tab_inbox',
        title: '今日',
        order: 0,
        createdAt: now,
        updatedAt: now,
        content: [
          '# 今日聚焦',
          '- [ ] 体验 Slip 桌面贴纸与卷起折叠',
          '- [ ] 在设置中连接 Google Drive / Tasks / Calendar 同步',
          '- [ ] 试试用 Agent（CLI 或 MCP）批量写入待办',
          '',
          '> 支持自由 Markdown 笔记与复选框混排。',
        ].join('\n'),
      },
      {
        id: 'tab_work',
        title: '工作',
        order: 1,
        createdAt: now,
        updatedAt: now,
        content: '# 工作清单\n- [ ] 整理本周核心事项\n',
      },
      {
        id: 'tab_life',
        title: '灵感',
        order: 2,
        createdAt: now,
        updatedAt: now,
        content: '# 随手记\n把一闪而过的想法先丢在这里，随时让 Agent 帮你整理。\n',
      },
    ],
  };
}

function defaultConfig(): SlipConfig {
  return {
    theme: 'modern-glass',
    alwaysOnTop: false,
    launchAtStartup: true,
    rolledUp: false,
    windowBounds: { width: 380, height: 520 },
    googleDrive: {
      clientId: '',
      syncTasks: false,
      syncCalendar: false,
      calendarId: 'primary',
    },
  };
}

function readDocument(): SlipDocument {
  ensureSlipDir();
  if (!fs.existsSync(DATA_PATH)) {
    const doc = defaultDoc();
    writeDocument(doc);
    return doc;
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8')) as SlipDocument;
  } catch {
    return defaultDoc();
  }
}

function sanitizeFilename(title: string): string {
  return title.replace(/[<>:"/\\|?*]/g, '_').trim() || 'untitled';
}

function writeDocument(doc: SlipDocument): void {
  ensureSlipDir();
  fs.writeFileSync(DATA_PATH, JSON.stringify(doc, null, 2), 'utf8');
  // Mirror human-readable markdown pages
  for (const tab of doc.tabs) {
    const file = path.join(PAGES_DIR, `${sanitizeFilename(tab.title)}.md`);
    fs.writeFileSync(file, tab.content, 'utf8');
  }
}

function readConfig(): SlipConfig {
  ensureSlipDir();
  const base = defaultConfig();
  if (!fs.existsSync(CONFIG_PATH)) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(base, null, 2), 'utf8');
    return base;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as Partial<SlipConfig>;
    return {
      ...base,
      ...parsed,
      googleDrive: {
        ...base.googleDrive,
        ...(parsed.googleDrive ?? {}),
      },
    };
  } catch {
    return base;
  }
}

function writeConfig(cfg: SlipConfig): void {
  ensureSlipDir();
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
}

function applyRollState(rolled: boolean): void {
  if (!mainWindow) return;
  const bounds = mainWindow.getBounds();
  if (rolled) {
    if (bounds.height > ROLLED_HEIGHT + 20) {
      expandedHeight = bounds.height;
    }
    mainWindow.setResizable(false);
    mainWindow.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: ROLLED_HEIGHT }, true);
  } else {
    mainWindow.setResizable(true);
    mainWindow.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: expandedHeight }, true);
  }
}

function applyPinState(pinned: boolean): void {
  if (!mainWindow) return;
  if (pinned) {
    mainWindow.setAlwaysOnTop(true, 'floating');
  } else {
    mainWindow.setAlwaysOnTop(false);
    // Keep it attached to the desktop layer (non-intrusive)
    if (process.platform === 'darwin') {
      mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
    }
  }
}

function createWindow(): void {
  const cfg = readConfig();
  const display = screen.getPrimaryDisplay().workArea;
  const width = cfg.windowBounds?.width ?? 380;
  expandedHeight = cfg.windowBounds?.height ?? 520;
  const height = cfg.rolledUp ? ROLLED_HEIGHT : expandedHeight;
  const x = cfg.windowBounds?.x ?? Math.max(20, display.x + display.width - width - 28);
  const y = cfg.windowBounds?.y ?? display.y + 32;

  mainWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    minWidth: 280,
    minHeight: ROLLED_HEIGHT,
    frame: false,
    transparent: true,
    resizable: !cfg.rolledUp,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  applyPinState(cfg.alwaysOnTop);

  // Persist bounds on move/resize
  const saveBounds = () => {
    if (!mainWindow) return;
    const b = mainWindow.getBounds();
    const currentCfg = readConfig();
    if (!currentCfg.rolledUp && b.height > ROLLED_HEIGHT + 20) {
      expandedHeight = b.height;
    }
    currentCfg.windowBounds = {
      x: b.x,
      y: b.y,
      width: b.width,
      height: expandedHeight,
    };
    writeConfig(currentCfg);
  };

  mainWindow.on('moved', saveBounds);
  mainWindow.on('resized', saveBounds);
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  const devUrl = process.env.SLIP_DEV_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    const bundledIndex = path.resolve(__dirname, '../web-dist/index.html');
    const workspaceIndex = path.resolve(__dirname, '../../web/dist/index.html');
    const targetIndex = fs.existsSync(bundledIndex) ? bundledIndex : workspaceIndex;
    void mainWindow.loadFile(targetIndex);
  }
}

function createTray(): void {
  // Simple inline 16x16 SVG icon for cross-platform tray
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect x="2" y="1" width="12" height="14" rx="3" fill="#2563eb"/><rect x="4" y="4" width="8" height="2" rx="1" fill="#fff"/><rect x="4" y="8" width="6" height="2" rx="1" fill="#fff"/></svg>`;
  const icon = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
  tray = new Tray(icon);
  tray.setToolTip('Slip — 桌面纸张便签');

  const rebuildMenu = () => {
    const cfg = readConfig();
    const menu = Menu.buildFromTemplate([
      {
        label: '显示 / 聚焦 Slip',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
        },
      },
      {
        label: cfg.rolledUp ? '展开纸张' : '卷起纸张',
        click: () => {
          const next = !readConfig().rolledUp;
          const updated = { ...readConfig(), rolledUp: next };
          writeConfig(updated);
          applyRollState(next);
          mainWindow?.webContents.send('slip:external-update', { doc: readDocument() });
          rebuildMenu();
        },
      },
      {
        label: cfg.alwaysOnTop ? '切回贴桌面底层' : '一键置顶',
        click: () => {
          const next = !readConfig().alwaysOnTop;
          const updated = { ...readConfig(), alwaysOnTop: next };
          writeConfig(updated);
          applyPinState(next);
          rebuildMenu();
        },
      },
      { type: 'separator' },
      {
        label: '退出 Slip',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray?.setContextMenu(menu);
  };

  rebuildMenu();
  tray.on('click', () => {
    if (mainWindow?.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow?.show();
    }
  });
}

function startLocalBridge(): void {
  bridgeServer = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/notify') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const notify = body ? (JSON.parse(body) as SlipUiNotifyPayload) : undefined;
          const doc = readDocument();
          if (notify?.expand) {
            const cfg = readConfig();
            if (cfg.rolledUp) {
              cfg.rolledUp = false;
              writeConfig(cfg);
              applyRollState(false);
            }
            mainWindow?.show();
          }
          mainWindow?.webContents.send('slip:external-update', { doc, notify });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        }
      });
      return;
    }

    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, app: 'slip-desktop' }));
      return;
    }

    res.writeHead(404);
    res.end();
  });

  bridgeServer.on('error', () => {
    // Ignore if port is already bound by another instance
  });

  bridgeServer.listen(BRIDGE_PORT, '127.0.0.1');
}

async function runDesktopGoogleOAuth(
  clientId: string,
  scopes: string[]
): Promise<{ accessToken: string; expiresIn: number; userEmail?: string }> {
  if (activeOAuthServer) {
    try {
      activeOAuthServer.close();
    } catch {
      // ignore
    }
    activeOAuthServer = null;
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (activeOAuthServer === server) activeOAuthServer = null;
      try {
        server.close();
      } catch {
        // ignore
      }
      fn();
    };

    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');

      if (reqUrl.pathname === '/callback') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><html><body style="font-family:sans-serif;padding:24px;">
          <h3>Slip 授权处理中...</h3>
          <script>
            const params = new URLSearchParams(window.location.hash.slice(1));
            const token = params.get('access_token');
            const expiresIn = params.get('expires_in') || '3600';
            if (token) {
              fetch('/token?access_token=' + encodeURIComponent(token) + '&expires_in=' + encodeURIComponent(expiresIn))
                .then(() => { document.body.innerHTML = '<h3>✅ Slip 授权成功！你可以关闭此页面返回桌面。</h3>'; });
            } else {
              document.body.innerHTML = '<h3>❌ 未获取到授权令牌，请重试。</h3>';
            }
          </script>
        </body></html>`);
        return;
      }

      if (reqUrl.pathname === '/token') {
        const accessToken = reqUrl.searchParams.get('access_token');
        const expiresIn = Number(reqUrl.searchParams.get('expires_in') || '3600');
        res.writeHead(200);
        res.end('ok');

        if (!accessToken) {
          finish(() => reject(new Error('Google OAuth 未返回 access_token')));
          return;
        }

        const controller = new AbortController();
        const infoTimer = setTimeout(() => controller.abort(), 3000);
        fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : {}))
          .then((info: unknown) => {
            clearTimeout(infoTimer);
            const email = (info as { email?: string }).email;
            finish(() => resolve({ accessToken, expiresIn, userEmail: email }));
          })
          .catch(() => {
            clearTimeout(infoTimer);
            finish(() => resolve({ accessToken, expiresIn }));
          });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    activeOAuthServer = server;
    server.on('error', (err) => {
      finish(() => reject(new Error(`本地授权端口 47822 启动失败: ${err.message}`)));
    });

    server.listen(47822, '127.0.0.1', () => {
      const redirectUri = 'http://127.0.0.1:47822/callback';
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'token');
      authUrl.searchParams.set('scope', scopes.join(' '));
      authUrl.searchParams.set('prompt', 'consent');
      void shell.openExternal(authUrl.toString());
    });

    setTimeout(() => {
      finish(() => reject(new Error('Google 登录超时，请重试')));
    }, 180_000);
  });
}

function registerIpc(): void {
  ipcMain.handle('slip:load-doc', () => readDocument());
  ipcMain.handle('slip:save-doc', (_e, doc: SlipDocument) => writeDocument(doc));
  ipcMain.handle('slip:load-config', () => readConfig());
  ipcMain.handle('slip:save-config', (_e, cfg: SlipConfig) => writeConfig(cfg));
  ipcMain.handle('slip:set-rolled', (_e, rolled: boolean) => applyRollState(rolled));
  ipcMain.handle('slip:set-pin', (_e, pinned: boolean) => applyPinState(pinned));
  ipcMain.handle('slip:set-startup', (_e, enabled: boolean) => {
    app.setLoginItemSettings({ openAtLogin: enabled });
  });
  ipcMain.handle('slip:minimize-tray', () => mainWindow?.hide());
  ipcMain.handle('slip:google-oauth', (_e, args: { clientId: string; scopes: string[] }) =>
    runDesktopGoogleOAuth(args.clientId, args.scopes)
  );
}

app.whenReady().then(() => {
  const cfg = readConfig();
  app.setLoginItemSettings({ openAtLogin: cfg.launchAtStartup });
  registerIpc();
  createWindow();
  createTray();
  startLocalBridge();
});

app.on('before-quit', () => {
  isQuitting = true;
  bridgeServer?.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
