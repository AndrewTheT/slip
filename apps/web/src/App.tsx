import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SlipConfig,
  SlipDocument,
  ThemeId,
  archiveCompletedTodos,
  batchWrite,
  createDefaultDocument,
  createTab,
  deleteTab,
  extractAllTodos,
  parseTodoLine,
  renameTab,
  toggleTodo,
  updateTabContent,
} from '@slip/core';
import { HeaderBar } from './components/HeaderBar';
import { PaperEditor } from './components/PaperEditor';
import { SettingsModal } from './components/SettingsModal';
import { TodoOverviewModal } from './components/TodoOverviewModal';
import {
  DEFAULT_CONFIG,
  consumeWebOAuthCallbackIfPresent,
  isDesktopEnv,
  loadConfig,
  loadDocument,
  runFullGoogleSync,
  saveConfig,
  saveDocument,
  signInWithGoogle,
} from './services/storage';

const THEME_ORDER: ThemeId[] = ['modern-glass', 'warm-paper', 'midnight-slate'];

export const App: React.FC = () => {
  const isDesktop = isDesktopEnv();
  const [doc, setDoc] = useState<SlipDocument>(createDefaultDocument);
  const [config, setConfig] = useState<SlipConfig>(DEFAULT_CONFIG);
  const [showSettings, setShowSettings] = useState(false);
  const [showOverview, setShowOverview] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [highlighted, setHighlighted] = useState(false);
  const [toast, setToast] = useState<string>('');
  const saveTimerRef = useRef<number | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 3600);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [loadedDoc, loadedCfg] = await Promise.all([loadDocument(), loadConfig()]);
      if (!mounted) return;
      setDoc(loadedDoc);
      const oauthCfg = await consumeWebOAuthCallbackIfPresent(loadedCfg);
      if (!mounted) return;
      if (oauthCfg) {
        setConfig(oauthCfg);
        flashToast(`已连接 Google 账号：${oauthCfg.googleDrive.userEmail || '授权成功'}`);
        setIsSyncing(true);
        void runFullGoogleSync(loadedDoc, oauthCfg)
          .then((res) => {
            if (!mounted) return;
            setDoc(res.doc);
            setConfig(res.config);
            flashToast(`同步完成 · ${res.summaryText}`);
          })
          .catch((err) => {
            if (!mounted) return;
            flashToast(`同步失败：${err instanceof Error ? err.message : String(err)}`);
          })
          .finally(() => {
            if (mounted) setIsSyncing(false);
          });
      } else {
        setConfig(loadedCfg);
      }
    })();

    let unsub: (() => void) | undefined;
    if (window.slipDesktop) {
      unsub = window.slipDesktop.onExternalUpdate(({ doc: nextDoc, notify }) => {
        setDoc(nextDoc);
        if (notify?.expand) {
          setConfig((prev) => ({ ...prev, rolledUp: false }));
        }
        if (notify?.highlight) {
          setHighlighted(true);
          window.setTimeout(() => setHighlighted(false), 4500);
        }
        if (notify?.message) {
          flashToast(notify.message);
        }
      });
    }

    return () => {
      mounted = false;
      unsub?.();
    };
  }, [flashToast]);

  const persistDoc = useCallback((next: SlipDocument) => {
    setDoc(next);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void saveDocument(next);
    }, 180);
  }, []);

  const persistConfig = useCallback(async (next: SlipConfig) => {
    setConfig(next);
    await saveConfig(next);
    if (window.slipDesktop) {
      await window.slipDesktop.setAlwaysOnTop(next.alwaysOnTop);
      await window.slipDesktop.setLaunchAtStartup(next.launchAtStartup);
      await window.slipDesktop.setRolledUp(next.rolledUp);
    }
  }, []);

  const activeTab = useMemo(
    () => doc.tabs.find((t) => t.id === doc.activeTabId) ?? doc.tabs[0],
    [doc]
  );

  const openTodoCount = useMemo(() => extractAllTodos(doc, true).length, [doc]);

  const handleSelectTab = (id: string) => {
    persistDoc({ ...doc, activeTabId: id });
  };

  const handleAddTab = () => {
    const title = window.prompt('新分页名称：', '新分类');
    if (!title || !title.trim()) return;
    const { doc: next } = createTab(doc, title.trim(), `# ${title.trim()}\n`);
    persistDoc(next);
  };

  const handleRenameActiveTab = () => {
    if (!activeTab) return;
    const title = window.prompt('重命名分页：', activeTab.title);
    if (!title || !title.trim()) return;
    persistDoc(renameTab(doc, activeTab.id, title.trim()));
  };

  const handleDeleteActiveTab = () => {
    if (!activeTab || doc.tabs.length <= 1) return;
    if (!window.confirm(`确定删除分页「${activeTab.title}」吗？`)) return;
    persistDoc(deleteTab(doc, activeTab.id));
  };

  const handleToggleRollUp = async () => {
    const nextRolled = !config.rolledUp;
    const nextCfg = { ...config, rolledUp: nextRolled };
    setConfig(nextCfg);
    await saveConfig(nextCfg);
    if (window.slipDesktop) {
      await window.slipDesktop.setRolledUp(nextRolled);
    }
  };

  const handleTogglePin = async () => {
    const nextPinned = !config.alwaysOnTop;
    const nextCfg = { ...config, alwaysOnTop: nextPinned };
    setConfig(nextCfg);
    await saveConfig(nextCfg);
    if (window.slipDesktop) {
      await window.slipDesktop.setAlwaysOnTop(nextPinned);
    }
    flashToast(nextPinned ? '已置顶显示' : '已贴回桌面底层');
  };

  const handleCycleTheme = async () => {
    const idx = THEME_ORDER.indexOf(config.theme);
    const nextTheme = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    await persistConfig({ ...config, theme: nextTheme });
  };

  const handleSyncNow = async () => {
    if (!config.googleDrive.accessToken) {
      setShowSettings(true);
      return;
    }
    setIsSyncing(true);
    try {
      const res = await runFullGoogleSync(doc, config);
      setDoc(res.doc);
      setConfig(res.config);
      flashToast(`同步完成 · ${res.summaryText}`);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : '同步失败');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSignInGoogle = async (clientId: string, syncTasks: boolean, syncCalendar: boolean) => {
    const draftConfig: SlipConfig = {
      ...config,
      googleDrive: {
        ...config.googleDrive,
        clientId,
        syncTasks,
        syncCalendar,
      },
    };
    const signedIn = await signInWithGoogle(draftConfig);
    setConfig(signedIn);
    flashToast(`已连接 Google 账号：${signedIn.googleDrive.userEmail || '授权成功'}`);
    // Run initial sync asynchronously so login UI finishes immediately
    setIsSyncing(true);
    void runFullGoogleSync(doc, signedIn)
      .then((res) => {
        setDoc(res.doc);
        setConfig(res.config);
        flashToast(`首次同步完成 · ${res.summaryText}`);
      })
      .catch((err) => {
        flashToast(`同步失败：${err instanceof Error ? err.message : String(err)}`);
      })
      .finally(() => {
        setIsSyncing(false);
      });
  };

  const handleSignOutGoogle = async () => {
    const cleared: SlipConfig = {
      ...config,
      googleDrive: {
        ...config.googleDrive,
        accessToken: undefined,
        refreshToken: undefined,
        tokenExpiresAt: undefined,
        userEmail: undefined,
      },
    };
    await persistConfig(cleared);
    flashToast('已断开 Google 连接');
  };

  return (
    <div
      className={`slip-shell theme-${config.theme} ${config.rolledUp ? 'is-rolled' : ''} ${
        !isDesktop ? 'is-web' : ''
      } ${highlighted ? 'is-highlighted' : ''}`}
    >
      <HeaderBar
        tabs={doc.tabs}
        activeTabId={activeTab?.id ?? ''}
        rolledUp={config.rolledUp}
        alwaysOnTop={config.alwaysOnTop}
        isDesktop={isDesktop}
        isSyncing={isSyncing}
        openTodoCount={openTodoCount}
        onSelectTab={handleSelectTab}
        onAddTab={handleAddTab}
        onRenameActiveTab={handleRenameActiveTab}
        onToggleRollUp={handleToggleRollUp}
        onTogglePin={handleTogglePin}
        onCycleTheme={handleCycleTheme}
        onSyncNow={handleSyncNow}
        onOpenOverview={() => setShowOverview(true)}
        onOpenSettings={() => setShowSettings(true)}
        onMinimize={() => void window.slipDesktop?.minimizeToTray()}
      />

      {!config.rolledUp && (
        <>
          {toast && (
            <div className="toast-banner">
              <span>{toast}</span>
              <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => setToast('')}>
                ×
              </button>
            </div>
          )}

          {activeTab && (
            <PaperEditor
              tab={activeTab}
              canDeleteTab={doc.tabs.length > 1}
              onChangeContent={(content) => persistDoc(updateTabContent(doc, activeTab.id, content))}
              onQuickAdd={(text, asTodo) => {
                const { doc: next } = batchWrite(doc, [
                  {
                    tab: activeTab.id,
                    type: asTodo ? 'todo' : 'note',
                    text,
                  },
                ]);
                persistDoc(next);
              }}
              onArchiveTabCompleted={() => {
                const { doc: next, result } = archiveCompletedTodos(doc, { tab: activeTab.id });
                persistDoc(next);
                flashToast(
                  result.archivedCount > 0
                    ? `已归档 ${result.archivedCount} 条已完成任务到「${result.archiveTabTitle}」`
                    : '本页暂无已完成任务'
                );
              }}
              onClearTabCompleted={() => {
                const remaining = activeTab.content
                  .split(/\r?\n/)
                  .filter((line) => {
                    const p = parseTodoLine(line);
                    return !(p && p.checked);
                  })
                  .join('\n');
                persistDoc(updateTabContent(doc, activeTab.id, remaining));
                flashToast('已清除本页所有已完成任务');
              }}
              onDeleteTab={handleDeleteActiveTab}
            />
          )}

          <footer className="slip-footer">
            <span>未完成待办：{openTodoCount}</span>
            <span>
              {config.googleDrive.lastSyncedAt
                ? `已同步 ${new Date(config.googleDrive.lastSyncedAt).toLocaleTimeString()}`
                : '本地模式（点击同步连接 Google）'}
            </span>
          </footer>
        </>
      )}

      {showSettings && (
        <SettingsModal
          config={config}
          isDesktop={isDesktop}
          onClose={() => setShowSettings(false)}
          onUpdateConfig={(next) => void persistConfig(next)}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={() => void handleSignOutGoogle()}
        />
      )}

      {showOverview && (
        <TodoOverviewModal
          doc={doc}
          onClose={() => setShowOverview(false)}
          onToggleTodo={(tabId, lineIndex) => {
            const res = toggleTodo(doc, { tab: tabId, lineIndex });
            persistDoc(res.doc);
          }}
          onArchiveCompleted={() => {
            const { doc: next, result } = archiveCompletedTodos(doc);
            persistDoc(next);
            flashToast(
              result.archivedCount > 0
                ? `已归档 ${result.archivedCount} 条已完成任务到「${result.archiveTabTitle}」`
                : '暂无可归档的已完成任务'
            );
          }}
        />
      )}
    </div>
  );
};
