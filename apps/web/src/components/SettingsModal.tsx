import React, { useState } from 'react';
import { SlipConfig, ThemeId } from '@slip/core';
import { Cloud, LogIn, LogOut, X } from 'lucide-react';

interface SettingsModalProps {
  config: SlipConfig;
  isDesktop: boolean;
  onClose: () => void;
  onUpdateConfig: (next: SlipConfig) => void;
  onSignInGoogle: (clientId: string, syncTasks: boolean, syncCalendar: boolean) => Promise<void>;
  onSignOutGoogle: () => void;
}

const THEMES: Array<{ id: ThemeId; label: string }> = [
  { id: 'modern-glass', label: '极简现代（默认）' },
  { id: 'warm-paper', label: '暖白纸张' },
  { id: 'midnight-slate', label: '暗夜磨砂' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  config,
  isDesktop,
  onClose,
  onUpdateConfig,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [clientId, setClientId] = useState(config.googleDrive.clientId);
  const [syncTasks, setSyncTasks] = useState(Boolean(config.googleDrive.syncTasks));
  const [syncCalendar, setSyncCalendar] = useState(Boolean(config.googleDrive.syncCalendar));
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSaveAndSignIn = async () => {
    setError('');
    setAuthBusy(true);
    try {
      await onSignInGoogle(clientId.trim(), syncTasks, syncCalendar);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title-row">
          <div className="modal-title">Slip 设置</div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="setting-group">
          <div style={{ fontWeight: 600, fontSize: 13 }}>外观主题</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`pill-btn ${config.theme === t.id ? 'primary' : ''}`}
                onClick={() => onUpdateConfig({ ...config, theme: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {isDesktop && (
          <div className="setting-group">
            <div style={{ fontWeight: 600, fontSize: 13 }}>桌面行为</div>
            <label className="setting-row">
              <span>开机自动启动</span>
              <input
                type="checkbox"
                checked={config.launchAtStartup}
                onChange={(e) =>
                  onUpdateConfig({ ...config, launchAtStartup: e.target.checked })
                }
              />
            </label>
            <label className="setting-row">
              <span>始终置顶（取消则贴在桌面底层）</span>
              <input
                type="checkbox"
                checked={config.alwaysOnTop}
                onChange={(e) =>
                  onUpdateConfig({ ...config, alwaysOnTop: e.target.checked })
                }
              />
            </label>
          </div>
        )}

        <div className="setting-group">
          <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Cloud size={15} /> Google 多端同步
          </div>
          <div className="setting-desc">
            使用你自己的 Google Cloud OAuth Client ID（免费，支持最多 100 个测试账号）。详细步骤见项目中的 docs/google-oauth-setup.md。
          </div>

          <input
            className="quick-add-input"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="粘贴你的 Google OAuth Client ID (.apps.googleusercontent.com)"
          />

          <label className="setting-row">
            <span>同时双向同步到 Google Tasks（待办事项）</span>
            <input
              type="checkbox"
              checked={syncTasks}
              onChange={(e) => {
                setSyncTasks(e.target.checked);
                onUpdateConfig({
                  ...config,
                  googleDrive: { ...config.googleDrive, clientId, syncTasks: e.target.checked },
                });
              }}
            />
          </label>

          <label className="setting-row">
            <span>将带日期时间的待办推送到 Google Calendar</span>
            <input
              type="checkbox"
              checked={syncCalendar}
              onChange={(e) => {
                setSyncCalendar(e.target.checked);
                onUpdateConfig({
                  ...config,
                  googleDrive: { ...config.googleDrive, clientId, syncCalendar: e.target.checked },
                });
              }}
            />
          </label>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              marginTop: 4,
              paddingTop: 6,
              borderTop: '1px solid var(--border-color)',
            }}
          >
            <div className="setting-desc" style={{ wordBreak: 'break-all' }}>
              {config.googleDrive.accessToken
                ? `已连接：${config.googleDrive.userEmail || 'Google 账号'}`
                : '尚未连接 Google 账号'}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {config.googleDrive.accessToken && (
                <button
                  className="pill-btn"
                  onClick={onSignOutGoogle}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <LogOut size={13} /> 断开
                </button>
              )}
              <button
                className="pill-btn primary"
                disabled={authBusy}
                onClick={handleSaveAndSignIn}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <LogIn size={13} /> {authBusy ? '登录中...' : '登录 / 刷新授权'}
              </button>
            </div>
          </div>

          {error && <div style={{ color: '#ef4444', fontSize: 12 }}>{error}</div>}
        </div>
      </div>
    </div>
  );
};
