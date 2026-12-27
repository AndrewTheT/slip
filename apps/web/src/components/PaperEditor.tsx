import React, { useMemo, useState } from 'react';
import { SlipTab, extractTodosFromTab, parseTodoLine, toggleTodoAtLine } from '@slip/core';
import { Archive, CheckSquare, Edit3, Eraser, Eye, Trash2, X } from 'lucide-react';

interface PaperEditorProps {
  tab: SlipTab;
  canDeleteTab: boolean;
  onChangeContent: (content: string) => void;
  onQuickAdd: (text: string, asTodo: boolean) => void;
  onArchiveTabCompleted: () => void;
  onClearTabCompleted: () => void;
  onDeleteTab: () => void;
}

export const PaperEditor: React.FC<PaperEditorProps> = ({
  tab,
  canDeleteTab,
  onChangeContent,
  onQuickAdd,
  onArchiveTabCompleted,
  onClearTabCompleted,
  onDeleteTab,
}) => {
  const [mode, setMode] = useState<'paper' | 'markdown'>('paper');
  const [draft, setDraft] = useState('');

  const completedCount = useMemo(
    () => extractTodosFromTab(tab).filter((t) => t.checked).length,
    [tab]
  );

  const handleSubmit = (asTodo: boolean) => {
    const clean = draft.trim();
    if (!clean) return;
    onQuickAdd(clean, asTodo);
    setDraft('');
  };

  const handleDeleteLine = (lineIndex: number) => {
    const nextLines = tab.content.split(/\r?\n/);
    nextLines.splice(lineIndex, 1);
    onChangeContent(nextLines.join('\n'));
  };

  const lines = tab.content.split(/\r?\n/);

  return (
    <div className="slip-body">
      <div className="quick-add-bar">
        <input
          className="quick-add-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(true);
            }
          }}
          placeholder="输入待办（回车添加）或日程如 2026-12-28 15:00 开会..."
        />
        <button className="pill-btn primary" onClick={() => handleSubmit(true)} title="添加为待办">
          + 待办
        </button>
        <button className="pill-btn" onClick={() => handleSubmit(false)} title="追加为普通笔记">
          + 笔记
        </button>
      </div>

      <div className="editor-toolbar">
        <span>
          {mode === 'paper' ? '纸张视图' : 'Markdown 编辑'}
        </span>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {mode === 'paper' && completedCount > 0 && (
            <>
              <button
                className="pill-btn"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px' }}
                onClick={onArchiveTabCompleted}
                title="把本页已完成待办归档到「已完成」分页"
              >
                <Archive size={12} /> 归档({completedCount})
              </button>
              <button
                className="pill-btn"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px' }}
                onClick={onClearTabCompleted}
                title="直接删除本页所有已完成待办"
              >
                <Eraser size={12} /> 清除已完成
              </button>
            </>
          )}
          <button
            className="pill-btn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px' }}
            onClick={() => setMode((m) => (m === 'paper' ? 'markdown' : 'paper'))}
          >
            {mode === 'paper' ? (
              <>
                <Edit3 size={12} /> 编辑 Markdown
              </>
            ) : (
              <>
                <Eye size={12} /> 返回纸张
              </>
            )}
          </button>
          {mode === 'markdown' && canDeleteTab && (
            <button
              className="pill-btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                color: '#ef4444',
              }}
              onClick={onDeleteTab}
              title="删除当前分页"
            >
              <Trash2 size={12} /> 删此页
            </button>
          )}
        </div>
      </div>

      <div className="editor-scroll">
        {mode === 'markdown' ? (
          <textarea
            className="paper-textarea"
            value={tab.content}
            onChange={(e) => onChangeContent(e.target.value)}
            placeholder="在这里自由书写 Markdown，用 - [ ] 创建待办..."
            autoFocus
          />
        ) : (
          <div className="paper-lines">
            {lines.map((line, idx) => {
              const todo = parseTodoLine(line);
              if (todo) {
                return (
                  <div key={`${idx}-${line}`} className="paper-todo-row">
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, flex: 1, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        className="paper-todo-checkbox"
                        checked={todo.checked}
                        onChange={() => {
                          const res = toggleTodoAtLine(tab.content, idx);
                          onChangeContent(res.content);
                        }}
                      />
                      <span className={`paper-todo-text ${todo.checked ? 'checked' : ''}`}>
                        {todo.text}
                      </span>
                    </label>
                    <button
                      className="todo-delete-btn"
                      onClick={() => handleDeleteLine(idx)}
                      title="删除此条待办"
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              }
              if (line.startsWith('# ')) {
                return (
                  <div key={idx} className="paper-heading-1">
                    {line.slice(2)}
                  </div>
                );
              }
              if (line.startsWith('## ')) {
                return (
                  <div key={idx} className="paper-heading-2">
                    {line.slice(3)}
                  </div>
                );
              }
              if (line.startsWith('> ')) {
                return (
                  <div key={idx} className="paper-todo-row">
                    <div className="paper-quote" style={{ flex: 1 }}>
                      {line.slice(2)}
                    </div>
                    <button
                      className="todo-delete-btn"
                      onClick={() => handleDeleteLine(idx)}
                      title="删除此行"
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              }
              if (line.trim() === '') {
                return <div key={idx} className="paper-spacer" />;
              }
              return (
                <div key={idx} className="paper-todo-row">
                  <div
                    className="paper-text-line"
                    style={{ flex: 1 }}
                    onDoubleClick={() => setMode('markdown')}
                    title="双击进入 Markdown 编辑"
                  >
                    {line}
                  </div>
                  <button
                    className="todo-delete-btn"
                    onClick={() => handleDeleteLine(idx)}
                    title="删除此行"
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
            {tab.content.trim() === '' && (
              <div
                style={{
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  padding: '24px 8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  lineHeight: 1.6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  <CheckSquare size={15} />
                  <span>{tab.title === '灵感' ? '随手记' : `${tab.title}还是空的`}</span>
                </div>
                <div>
                  {tab.title === '灵感'
                    ? '把一闪而过的想法先丢在这里，随时让 Agent 帮你整理。'
                    : '支持自由 Markdown 笔记与复选框混排。在上方直接添加待办，或切换 Markdown 自由书写。'}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
