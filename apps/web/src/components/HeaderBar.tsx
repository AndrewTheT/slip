import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  ListChecks,
  Minus,
  Palette,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { SlipTab } from '@slip/core';

interface HeaderBarProps {
  tabs: SlipTab[];
  activeTabId: string;
  rolledUp: boolean;
  alwaysOnTop: boolean;
  isDesktop: boolean;
  isSyncing: boolean;
  openTodoCount: number;
  onSelectTab: (id: string) => void;
  onAddTab: () => void;
  onRenameActiveTab: () => void;
  onToggleRollUp: () => void;
  onTogglePin: () => void;
  onCycleTheme: () => void;
  onSyncNow: () => void;
  onOpenOverview: () => void;
  onOpenSettings: () => void;
  onMinimize: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  tabs,
  activeTabId,
  rolledUp,
  alwaysOnTop,
  isDesktop,
  isSyncing,
  openTodoCount,
  onSelectTab,
  onAddTab,
  onRenameActiveTab,
  onToggleRollUp,
  onTogglePin,
  onCycleTheme,
  onSyncNow,
  onOpenOverview,
  onOpenSettings,
  onMinimize,
}) => {
  const sortedTabs = [...tabs].sort((a, b) => a.order - b.order);

  return (
    <header className="slip-header">
      <div className="slip-brand" title="Slip 桌面纸张便签">
        <span className="slip-brand-dot" />
        <span>Slip</span>
      </div>

      <div className="slip-tabs-strip no-drag">
        {sortedTabs.map((tab) => (
          <button
            key={tab.id}
            className={`slip-tab ${tab.id === activeTabId ? 'active' : ''}`}
            onClick={() => onSelectTab(tab.id)}
            onDoubleClick={() => {
              if (tab.id === activeTabId) onRenameActiveTab();
            }}
            title="单击切换，双击重命名"
          >
            {tab.title}
          </button>
        ))}
        <button className="icon-btn" onClick={onAddTab} title="新建分页">
          <Plus size={14} />
        </button>
      </div>

      <div className="slip-actions no-drag">
        <button
          className="icon-btn"
          onClick={onOpenOverview}
          title={`未完成待办一览 (${openTodoCount})`}
        >
          <ListChecks size={15} />
        </button>
        <button
          className="icon-btn"
          onClick={onSyncNow}
          disabled={isSyncing}
          title="立即同步 Google"
        >
          <RefreshCw size={14} className={isSyncing ? 'spin' : ''} />
        </button>
        <button className="icon-btn" onClick={onCycleTheme} title="切换纸张主题">
          <Palette size={14} />
        </button>
        {isDesktop && (
          <button
            className={`icon-btn ${alwaysOnTop ? 'active' : ''}`}
            onClick={onTogglePin}
            title={alwaysOnTop ? '已置顶（点击切回贴桌面底层）' : '贴在桌面底层（点击一键置顶）'}
          >
            {alwaysOnTop ? <Pin size={14} /> : <PinOff size={14} />}
          </button>
        )}
        <button
          className={`icon-btn ${rolledUp ? 'active' : ''}`}
          onClick={onToggleRollUp}
          title={rolledUp ? '展开纸张' : '卷起纸张'}
        >
          {rolledUp ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
        <button className="icon-btn" onClick={onOpenSettings} title="设置与同步">
          <Settings size={14} />
        </button>
        {isDesktop && (
          <button className="icon-btn" onClick={onMinimize} title="最小化到托盘">
            <Minus size={15} />
          </button>
        )}
      </div>
    </header>
  );
};
