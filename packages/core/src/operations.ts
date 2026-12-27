import {
  ArchiveResult,
  BatchWriteItem,
  BatchWriteResult,
  SlipDocument,
  SlipTab,
} from './types.js';
import {
  appendLines,
  extractAllTodos,
  formatTodoLine,
  parseTodoLine,
  searchDocument,
  toggleTodoAtLine,
} from './markdown.js';

export function nowIso(): string {
  return new Date().toISOString();
}

export function generateId(prefix = 'tab'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function createDefaultDocument(): SlipDocument {
  const now = nowIso();
  const inboxId = 'tab_inbox';
  const workId = 'tab_work';
  const lifeId = 'tab_life';
  return {
    version: 1,
    updatedAt: now,
    activeTabId: inboxId,
    tabs: [
      {
        id: inboxId,
        title: '今日',
        order: 0,
        createdAt: now,
        updatedAt: now,
        content: [
          '# 今日聚焦',
          '- [ ] 体验 Slip 桌面贴纸与卷起折叠',
          '- [ ] 在设置中连接 Google Drive 实现多端同步',
          '- [ ] 试试用 Agent（CLI 或 MCP）批量写入待办',
          '',
          '> 支持自由 Markdown 笔记与复选框混排。',
        ].join('\n'),
      },
      {
        id: workId,
        title: '工作',
        order: 1,
        createdAt: now,
        updatedAt: now,
        content: ['# 工作清单', '- [ ] 整理本周核心事项'].join('\n'),
      },
      {
        id: lifeId,
        title: '灵感',
        order: 2,
        createdAt: now,
        updatedAt: now,
        content: ['# 随手记', '把一闪而过的想法先丢在这里，随时让 Agent 帮你整理。'].join('\n'),
      },
    ],
  };
}

export function cloneDoc(doc: SlipDocument): SlipDocument {
  return JSON.parse(JSON.stringify(doc)) as SlipDocument;
}

export function findTab(doc: SlipDocument, tabRef?: string): SlipTab | undefined {
  if (!tabRef) {
    return doc.tabs.find((t) => t.id === doc.activeTabId) ?? doc.tabs[0];
  }
  const normalized = tabRef.trim().toLowerCase();
  return (
    doc.tabs.find((t) => t.id === tabRef) ??
    doc.tabs.find((t) => t.title.trim().toLowerCase() === normalized)
  );
}

export function createTab(doc: SlipDocument, title: string, initialContent = ''): { doc: SlipDocument; tab: SlipTab } {
  const next = cloneDoc(doc);
  const now = nowIso();
  const maxOrder = next.tabs.reduce((acc, t) => Math.max(acc, t.order), -1);
  const tab: SlipTab = {
    id: generateId('tab'),
    title: title.trim() || '新分页',
    content: initialContent,
    order: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
  };
  next.tabs.push(tab);
  next.activeTabId = tab.id;
  next.updatedAt = now;
  return { doc: next, tab };
}

export function renameTab(doc: SlipDocument, tabRef: string, newTitle: string): SlipDocument {
  const next = cloneDoc(doc);
  const tab = findTab(next, tabRef);
  if (!tab) throw new Error(`Tab not found: ${tabRef}`);
  tab.title = newTitle.trim() || tab.title;
  tab.updatedAt = nowIso();
  next.updatedAt = tab.updatedAt;
  return next;
}

export function deleteTab(doc: SlipDocument, tabRef: string): SlipDocument {
  const next = cloneDoc(doc);
  if (next.tabs.length <= 1) {
    throw new Error('Cannot delete the last remaining tab');
  }
  const tab = findTab(next, tabRef);
  if (!tab) throw new Error(`Tab not found: ${tabRef}`);
  next.tabs = next.tabs.filter((t) => t.id !== tab.id);
  if (next.activeTabId === tab.id) {
    next.activeTabId = next.tabs[0].id;
  }
  next.updatedAt = nowIso();
  return next;
}

export function updateTabContent(doc: SlipDocument, tabRef: string, content: string): SlipDocument {
  const next = cloneDoc(doc);
  const tab = findTab(next, tabRef);
  if (!tab) throw new Error(`Tab not found: ${tabRef}`);
  tab.content = content;
  tab.updatedAt = nowIso();
  next.updatedAt = tab.updatedAt;
  return next;
}

export function batchWrite(doc: SlipDocument, items: BatchWriteItem[]): { doc: SlipDocument; result: BatchWriteResult } {
  const next = cloneDoc(doc);
  const now = nowIso();
  const touched = new Set<string>();
  const created: string[] = [];
  let addedCount = 0;

  for (const item of items) {
    let tab = findTab(next, item.tab);
    if (!tab && item.tab && item.createTabIfMissing !== false) {
      const maxOrder = next.tabs.reduce((acc, t) => Math.max(acc, t.order), -1);
      tab = {
        id: generateId('tab'),
        title: item.tab.trim(),
        content: `# ${item.tab.trim()}\n`,
        order: maxOrder + 1,
        createdAt: now,
        updatedAt: now,
      };
      next.tabs.push(tab);
      created.push(tab.title);
    }
    if (!tab) {
      tab = findTab(next);
    }
    if (!tab) {
      throw new Error('No available tab to write to');
    }

    const line = item.type === 'todo' ? formatTodoLine(item.text, Boolean(item.checked)) : item.text;
    tab.content = appendLines(tab.content, [line]);
    tab.updatedAt = now;
    touched.add(tab.title);
    addedCount++;
  }

  if (addedCount > 0) {
    next.updatedAt = now;
  }

  return {
    doc: next,
    result: {
      addedCount,
      touchedTabs: Array.from(touched),
      createdTabs: created,
    },
  };
}

export function toggleTodo(
  doc: SlipDocument,
  params: { tab?: string; lineIndex?: number; matchText?: string; checked?: boolean }
): { doc: SlipDocument; tabTitle: string; lineIndex: number; checked: boolean; text: string } {
  const next = cloneDoc(doc);
  const tab = findTab(next, params.tab);
  if (!tab) throw new Error(`Tab not found: ${params.tab ?? 'active'}`);

  let targetIndex = params.lineIndex;
  const lines = tab.content.split(/\r?\n/);

  if (targetIndex === undefined) {
    const query = (params.matchText ?? '').trim().toLowerCase();
    if (!query) throw new Error('Either lineIndex or matchText must be provided');
    targetIndex = lines.findIndex((line) => {
      const parsed = parseTodoLine(line);
      return parsed && parsed.text.toLowerCase().includes(query);
    });
    if (targetIndex === -1) {
      throw new Error(`No todo matching "${params.matchText}" found in tab "${tab.title}"`);
    }
  }

  const res = toggleTodoAtLine(tab.content, targetIndex, params.checked);
  const parsed = parseTodoLine(res.content.split(/\r?\n/)[targetIndex]);
  tab.content = res.content;
  tab.updatedAt = nowIso();
  next.updatedAt = tab.updatedAt;

  return {
    doc: next,
    tabTitle: tab.title,
    lineIndex: targetIndex,
    checked: res.checked,
    text: parsed?.text ?? '',
  };
}

export function moveLineBetweenTabs(
  doc: SlipDocument,
  params: { fromTab: string; toTab: string; lineIndex?: number; matchText?: string; createToTabIfMissing?: boolean }
): { doc: SlipDocument; movedLine: string; fromTitle: string; toTitle: string } {
  const next = cloneDoc(doc);
  const from = findTab(next, params.fromTab);
  if (!from) throw new Error(`Source tab not found: ${params.fromTab}`);

  let to = findTab(next, params.toTab);
  const now = nowIso();
  if (!to && params.createToTabIfMissing !== false) {
    const maxOrder = next.tabs.reduce((acc, t) => Math.max(acc, t.order), -1);
    to = {
      id: generateId('tab'),
      title: params.toTab.trim(),
      content: `# ${params.toTab.trim()}\n`,
      order: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    };
    next.tabs.push(to);
  }
  if (!to) throw new Error(`Target tab not found: ${params.toTab}`);
  if (from.id === to.id) throw new Error('Source and target tabs are the same');

  const lines = from.content.split(/\r?\n/);
  let idx = params.lineIndex;
  if (idx === undefined) {
    const q = (params.matchText ?? '').trim().toLowerCase();
    if (!q) throw new Error('Either lineIndex or matchText is required');
    idx = lines.findIndex((l) => l.toLowerCase().includes(q));
    if (idx === -1) throw new Error(`No line matching "${params.matchText}" found in "${from.title}"`);
  }
  if (idx < 0 || idx >= lines.length) {
    throw new Error(`Line index ${idx} out of range`);
  }

  const [movedLine] = lines.splice(idx, 1);
  from.content = lines.join('\n');
  from.updatedAt = now;

  to.content = appendLines(to.content, [movedLine]);
  to.updatedAt = now;
  next.updatedAt = now;

  return {
    doc: next,
    movedLine,
    fromTitle: from.title,
    toTitle: to.title,
  };
}

export function archiveCompletedTodos(
  doc: SlipDocument,
  options?: { tab?: string; archiveTabTitle?: string }
): { doc: SlipDocument; result: ArchiveResult } {
  const next = cloneDoc(doc);
  const archiveTitle = options?.archiveTabTitle?.trim() || '已完成';
  const now = nowIso();
  const dateTag = now.slice(0, 10);

  let archiveTab = findTab(next, archiveTitle);
  const collected: string[] = [];

  const targetTabs = options?.tab
    ? [findTab(next, options.tab)].filter((t): t is SlipTab => Boolean(t))
    : next.tabs.filter((t) => t.title.trim().toLowerCase() !== archiveTitle.toLowerCase());

  for (const tab of targetTabs) {
    if (archiveTab && tab.id === archiveTab.id) continue;
    const lines = tab.content.split(/\r?\n/);
    const remaining: string[] = [];
    let changed = false;

    for (const line of lines) {
      const parsed = parseTodoLine(line);
      if (parsed && parsed.checked) {
        collected.push(`- [x] [${tab.title}] ${parsed.text} (${dateTag})`);
        changed = true;
      } else {
        remaining.push(line);
      }
    }

    if (changed) {
      tab.content = remaining.join('\n');
      tab.updatedAt = now;
    }
  }

  if (collected.length > 0) {
    if (!archiveTab) {
      const maxOrder = next.tabs.reduce((acc, t) => Math.max(acc, t.order), -1);
      archiveTab = {
        id: generateId('tab'),
        title: archiveTitle,
        content: `# ${archiveTitle}\n`,
        order: maxOrder + 1,
        createdAt: now,
        updatedAt: now,
      };
      next.tabs.push(archiveTab);
    }
    archiveTab.content = appendLines(archiveTab.content, collected);
    archiveTab.updatedAt = now;
    next.updatedAt = now;
  }

  return {
    doc: next,
    result: {
      archivedCount: collected.length,
      archiveTabId: archiveTab?.id ?? '',
      archiveTabTitle: archiveTab?.title ?? archiveTitle,
    },
  };
}

export function mergeDocuments(localDoc: SlipDocument, remoteDoc: SlipDocument): SlipDocument {
  // Tab-level Last-Write-Wins merge so concurrent edits on different tabs never clobber each other
  const mergedTabsMap = new Map<string, SlipTab>();

  for (const tab of remoteDoc.tabs) {
    mergedTabsMap.set(tab.id, { ...tab });
  }

  for (const localTab of localDoc.tabs) {
    const existing = mergedTabsMap.get(localTab.id);
    if (!existing) {
      mergedTabsMap.set(localTab.id, { ...localTab });
    } else {
      const localTime = Date.parse(localTab.updatedAt) || 0;
      const remoteTime = Date.parse(existing.updatedAt) || 0;
      if (localTime >= remoteTime) {
        mergedTabsMap.set(localTab.id, { ...localTab });
      }
    }
  }

  const tabs = Array.from(mergedTabsMap.values()).sort((a, b) => a.order - b.order);
  const localDocTime = Date.parse(localDoc.updatedAt) || 0;
  const remoteDocTime = Date.parse(remoteDoc.updatedAt) || 0;
  const newerActiveId = localDocTime >= remoteDocTime ? localDoc.activeTabId : remoteDoc.activeTabId;
  const activeTabId = tabs.some((t) => t.id === newerActiveId) ? newerActiveId : tabs[0]?.id ?? '';

  return {
    version: Math.max(localDoc.version, remoteDoc.version),
    updatedAt: localDocTime >= remoteDocTime ? localDoc.updatedAt : remoteDoc.updatedAt,
    activeTabId,
    tabs,
  };
}

export { extractAllTodos, searchDocument };
