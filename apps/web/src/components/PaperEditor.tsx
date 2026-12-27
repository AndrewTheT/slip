import React, { useState } from 'react';
import { SlipTab, parseTodoLine, toggleTodoAtLine } from '@slip/core';
import { CheckSquare, Edit3, Eye, Trash2 } from 'lucide-react';

interface PaperEditorProps {
  tab: SlipTab;
  canDeleteTab: boolean;
  onChangeContent: (content: string) => void;
  onQuickAdd: (text: string, asTodo: boolean) => void;
  onDeleteTab: () => void;
}

export const PaperEditor: React.FC<PaperEditorProps> = ({
  tab,
  canDeleteTab,
  onChangeContent,
  onQuickAdd,
  onDeleteTab,
}) => {
  const [mode, setMode] = useState<'paper' | 'markdown'>('paper');
  const [draft, setDraft] = useState('');

  const handleSubmit = (asTodo: boolean) => {
    const clean = draft.trim();
    if (!clean) return;
    onQuickAdd(clean, asTodo);
    setDraft('');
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
          {mode === 'paper' ? '纸张视图（点击复选框勾选）' : 'Markdown 自由编辑'}
        </span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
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
                <Eye size={12} /> 返回纸张视图
              </>
            )}
          </button>
          {canDeleteTab && (
            <button
              className="icon-btn"
              style={{ width: 24, height: 24 }}
              onClick={onDeleteTab}
              title="删除当前分页"
            >
              <Trash2 size={13} />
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
                  <label key={`${idx}-${line}`} className="paper-todo-row">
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
                  <div key={idx} className="paper-quote">
                    {line.slice(2)}
                  </div>
                );
              }
              if (line.trim() === '') {
                return <div key={idx} className="paper-spacer" />;
              }
              return (
                <div
                  key={idx}
                  className="paper-text-line"
                  onDoubleClick={() => setMode('markdown')}
                  title="双击进入 Markdown 编辑"
                >
                  {line}
                </div>
              );
            })}
            {tab.content.trim() === '' && (
              <div
                style={{
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  padding: '24px 6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <CheckSquare size={15} />
                <span>这一页还是空的，在上方快速添加待办，或切换到 Markdown 自由书写。</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
