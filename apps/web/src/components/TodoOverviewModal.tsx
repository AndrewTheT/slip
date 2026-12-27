import React, { useMemo, useState } from 'react';
import { SlipDocument, extractAllTodos } from '@slip/core';
import { Archive, Search, X } from 'lucide-react';

interface TodoOverviewModalProps {
  doc: SlipDocument;
  onClose: () => void;
  onToggleTodo: (tabId: string, lineIndex: number) => void;
  onArchiveCompleted: () => void;
}

export const TodoOverviewModal: React.FC<TodoOverviewModalProps> = ({
  doc,
  onClose,
  onToggleTodo,
  onArchiveCompleted,
}) => {
  const [query, setQuery] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(true);

  const items = useMemo(() => {
    const list = extractAllTodos(doc, onlyOpen);
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (i) => i.text.toLowerCase().includes(q) || i.tabTitle.toLowerCase().includes(q)
    );
  }, [doc, onlyOpen, query]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title-row">
          <div className="modal-title">跨分页待办总览</div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 9,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="quick-add-input"
              style={{ width: '100%', paddingLeft: 28 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索任务或分页名..."
            />
          </div>
          <button className="pill-btn" onClick={() => setOnlyOpen((v) => !v)}>
            {onlyOpen ? '仅未完成' : '全部待办'}
          </button>
          <button
            className="pill-btn"
            onClick={onArchiveCompleted}
            title="把所有已完成任务归档到“已完成”分页"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Archive size={13} /> 归档已完成
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '50vh', overflowY: 'auto' }}>
          {items.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '16px 4px', textAlign: 'center' }}>
              没有匹配的待办事项
            </div>
          ) : (
            items.map((item) => (
              <label key={`${item.tabId}-${item.lineIndex}`} className="paper-todo-row">
                <input
                  type="checkbox"
                  className="paper-todo-checkbox"
                  checked={item.checked}
                  onChange={() => onToggleTodo(item.tabId, item.lineIndex)}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className={`paper-todo-text ${item.checked ? 'checked' : ''}`}>
                    {item.text}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    分页：{item.tabTitle}
                  </span>
                </div>
              </label>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
