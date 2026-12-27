#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  archiveCompletedTodos,
  batchWrite,
  createTab,
  deleteTab,
  extractAllTodos,
  findTab,
  moveLineBetweenTabs,
  renameTab,
  searchDocument,
  toggleTodo,
  updateTabContent,
} from '@slip/core';
import {
  loadLocalDoc,
  notifyDesktop,
  runLocalGoogleSync,
  saveLocalDoc,
} from '@slip/cli/dist/storage.js';

const server = new McpServer({
  name: 'slip',
  version: '0.1.0',
});

server.tool(
  'slip_list_tabs',
  'List all Slip paper tabs along with their open todo counts. Call this before writing so you can route tasks into existing tabs instead of creating duplicates.',
  {},
  async () => {
    const doc = loadLocalDoc();
    const openTodos = extractAllTodos(doc, true);
    const tabs = [...doc.tabs]
      .sort((a, b) => a.order - b.order)
      .map((t) => ({
        id: t.id,
        title: t.title,
        isActive: t.id === doc.activeTabId,
        openTodos: openTodos.filter((i) => i.tabId === t.id).length,
      }));
    return {
      content: [{ type: 'text', text: JSON.stringify({ tabs }, null, 2) }],
    };
  }
);

server.tool(
  'slip_read_tab',
  'Read markdown content of a specific Slip tab (or all tabs when tab is omitted).',
  {
    tab: z.string().optional().describe('Tab title or ID. Omit to read all tabs.'),
  },
  async ({ tab }) => {
    const doc = loadLocalDoc();
    if (tab) {
      const found = findTab(doc, tab);
      if (!found) {
        return { isError: true, content: [{ type: 'text', text: `Tab not found: ${tab}` }] };
      }
      return { content: [{ type: 'text', text: JSON.stringify(found, null, 2) }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(doc, null, 2) }] };
  }
);

server.tool(
  'slip_list_todos',
  'List all markdown checkbox todos across all Slip tabs. Ideal for daily briefings and prioritization.',
  {
    onlyOpen: z.boolean().optional().default(true).describe('If true, return only unchecked todos.'),
  },
  async ({ onlyOpen }) => {
    const doc = loadLocalDoc();
    const todos = extractAllTodos(doc, onlyOpen);
    return {
      content: [{ type: 'text', text: JSON.stringify({ count: todos.length, todos }, null, 2) }],
    };
  }
);

server.tool(
  'slip_search',
  'Search text and todos across all Slip tabs.',
  {
    query: z.string().min(1).describe('Keyword to search for.'),
  },
  async ({ query }) => {
    const doc = loadLocalDoc();
    const matches = searchDocument(doc, query);
    return {
      content: [{ type: 'text', text: JSON.stringify({ query, count: matches.length, matches }, null, 2) }],
    };
  }
);

server.tool(
  'slip_batch_write',
  'Batch-add multiple todos and/or notes across one or more Slip tabs in a single operation. Preferred for voice dumps or long-conversation action items. Prefix scheduled todos with "YYYY-MM-DD HH:MM " so they can also sync to Google Calendar.',
  {
    items: z
      .array(
        z.object({
          tab: z.string().optional().describe('Target tab title or ID. Defaults to active tab.'),
          createTabIfMissing: z.boolean().optional().default(true),
          type: z.enum(['todo', 'note']).default('todo'),
          text: z.string().min(1),
          checked: z.boolean().optional().default(false),
        })
      )
      .min(1),
    expandDesktop: z
      .boolean()
      .optional()
      .default(false)
      .describe('If true, unrolls the desktop Slip paper window so the user notices immediately.'),
    highlightDesktop: z
      .boolean()
      .optional()
      .default(false)
      .describe('If true, briefly highlights the desktop Slip border for important reminders.'),
  },
  async ({ items, expandDesktop, highlightDesktop }) => {
    const doc = loadLocalDoc();
    const { doc: next, result } = batchWrite(doc, items);
    saveLocalDoc(next);
    await notifyDesktop({
      reason: 'mcp-batch-write',
      expand: expandDesktop,
      highlight: highlightDesktop,
      message: `Agent 批量写入 ${result.addedCount} 条内容（${result.touchedTabs.join(' / ')}）`,
    });
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  'slip_toggle_todo',
  'Check or uncheck a todo item in Slip.',
  {
    tab: z.string().optional().describe('Tab title or ID.'),
    matchText: z.string().optional().describe('Substring matching the todo text.'),
    lineIndex: z.number().int().nonnegative().optional(),
    checked: z.boolean().optional().describe('Explicit checked state; omit to toggle.'),
  },
  async ({ tab, matchText, lineIndex, checked }) => {
    const doc = loadLocalDoc();
    const res = toggleTodo(doc, { tab, matchText, lineIndex, checked });
    saveLocalDoc(res.doc);
    await notifyDesktop({
      reason: 'mcp-toggle',
      message: `${res.checked ? '已完成' : '已取消勾选'}：${res.text}`,
    });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { tabTitle: res.tabTitle, lineIndex: res.lineIndex, checked: res.checked, text: res.text },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  'slip_move_line',
  'Move a todo or note line from one Slip tab to another.',
  {
    fromTab: z.string().describe('Source tab title or ID.'),
    toTab: z.string().describe('Destination tab title or ID.'),
    matchText: z.string().optional(),
    lineIndex: z.number().int().nonnegative().optional(),
  },
  async ({ fromTab, toTab, matchText, lineIndex }) => {
    const doc = loadLocalDoc();
    const res = moveLineBetweenTabs(doc, { fromTab, toTab, matchText, lineIndex });
    saveLocalDoc(res.doc);
    await notifyDesktop({
      reason: 'mcp-move',
      message: `已移动条目：${res.fromTitle} → ${res.toTitle}`,
    });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { movedLine: res.movedLine, fromTitle: res.fromTitle, toTitle: res.toTitle },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  'slip_archive_completed',
  'Archive all completed todos into the "已完成" tab.',
  {
    tab: z.string().optional().describe('Optional single tab to archive from; omit for all tabs.'),
  },
  async ({ tab }) => {
    const doc = loadLocalDoc();
    const { doc: next, result } = archiveCompletedTodos(doc, { tab });
    saveLocalDoc(next);
    await notifyDesktop({
      reason: 'mcp-archive',
      message: `已归档 ${result.archivedCount} 条已完成任务`,
    });
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  'slip_manage_tab',
  'Create, rename, delete, or overwrite a Slip tab (useful for reorganizing messy notes into structured lists).',
  {
    action: z.enum(['create', 'rename', 'delete', 'overwrite']),
    tab: z.string().describe('Target tab title or ID (or new title when creating).'),
    newTitle: z.string().optional().describe('New title when action is rename.'),
    content: z.string().optional().describe('Markdown content when action is create or overwrite.'),
  },
  async ({ action, tab, newTitle, content }) => {
    const doc = loadLocalDoc();
    let next = doc;
    if (action === 'create') {
      next = createTab(doc, tab, content ?? `# ${tab}\n`).doc;
    } else if (action === 'rename') {
      if (!newTitle) return { isError: true, content: [{ type: 'text', text: 'newTitle is required for rename' }] };
      next = renameTab(doc, tab, newTitle);
    } else if (action === 'delete') {
      next = deleteTab(doc, tab);
    } else if (action === 'overwrite') {
      if (content === undefined) {
        return { isError: true, content: [{ type: 'text', text: 'content is required for overwrite' }] };
      }
      next = updateTabContent(doc, tab, content);
    }
    saveLocalDoc(next);
    await notifyDesktop({ reason: `mcp-tab-${action}` });
    return { content: [{ type: 'text', text: JSON.stringify({ ok: true, action, tab }) }] };
  }
);

server.tool(
  'slip_sync_google',
  'Trigger bidirectional sync with Google Drive, plus Google Tasks and Google Calendar if enabled in Slip settings.',
  {},
  async () => {
    const res = await runLocalGoogleSync();
    return {
      content: [{ type: 'text', text: JSON.stringify({ ok: res.ok, summary: res.summary }, null, 2) }],
    };
  }
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
