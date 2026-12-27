#!/usr/bin/env node
import * as fs from 'node:fs';
import {
  BatchWriteItem,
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
} from '@slip/core';
import { loadLocalDoc, notifyDesktop, runLocalGoogleSync, saveLocalDoc } from './storage.js';

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function printJson(data: unknown): void {
  process.stdout.write(JSON.stringify(data, null, 2) + '\n');
}

function printHelp(): void {
  console.log(`Slip CLI v0.1.0 — 桌面纸张便签与待办命令行工具

用法:
  slip tabs                                   列出所有分页
  slip read [--tab <名称>]                     读取指定分页或全部分页内容
  slip todos [--all]                          查看未完成待办（加 --all 查看全部）
  slip search <关键词>                         跨分页搜索内容
  slip add <内容> [--tab <名称>] [--note] [--expand] [--highlight]
                                              添加单条待办或笔记
  slip batch --json '<JSON数组>' [--expand] [--highlight]
  slip batch --file <items.json>              批量写入多条待办/笔记（推荐 Agent 使用）
  slip toggle --tab <名称> --match <关键词> [--done|--undone]
                                              勾选或取消勾选待办
  slip move --from <源分页> --to <目标分页> --match <关键词>
                                              跨分页移动条目
  slip archive [--tab <名称>]                  归档已完成待办到「已完成」分页
  slip tab create|rename|delete ...           管理分页
  slip sync                                   同步 Google Drive / Tasks / Calendar
  slip schema                                 输出 Agent 可读的批量写入结构说明
`);
}

async function main(): Promise<void> {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];

  if (!cmd || cmd === 'help' || flags.help) {
    printHelp();
    return;
  }

  if (cmd === 'schema') {
    printJson({
      batchItemSchema: {
        tab: 'string (optional, existing tab title/id; defaults to active tab)',
        createTabIfMissing: 'boolean (optional, default true)',
        type: "'todo' | 'note'",
        text: 'string (for scheduled calendar todos, prefix with YYYY-MM-DD HH:MM)',
        checked: 'boolean (optional, default false)',
      },
      example: [
        { tab: '工作', type: 'todo', text: '2026-12-28 15:00 产品需求评审' },
        { tab: '今日', type: 'todo', text: '回复客户邮件' },
        { tab: '灵感', type: 'note', text: '下周可以做一个自动化周报脚本' },
      ],
    });
    return;
  }

  if (cmd === 'tabs') {
    const doc = loadLocalDoc();
    const todos = extractAllTodos(doc, true);
    const tabs = [...doc.tabs]
      .sort((a, b) => a.order - b.order)
      .map((t) => ({
        id: t.id,
        title: t.title,
        isActive: t.id === doc.activeTabId,
        openTodos: todos.filter((i) => i.tabId === t.id).length,
        updatedAt: t.updatedAt,
      }));
    printJson({ tabs });
    return;
  }

  if (cmd === 'read') {
    const doc = loadLocalDoc();
    if (typeof flags.tab === 'string') {
      const tab = findTab(doc, flags.tab);
      if (!tab) throw new Error(`未找到分页: ${flags.tab}`);
      printJson(tab);
    } else {
      printJson(doc);
    }
    return;
  }

  if (cmd === 'todos') {
    const doc = loadLocalDoc();
    const items = extractAllTodos(doc, !flags.all);
    printJson({ count: items.length, todos: items });
    return;
  }

  if (cmd === 'search') {
    const query = positional.slice(1).join(' ');
    if (!query) throw new Error('请提供搜索关键词');
    const doc = loadLocalDoc();
    const matches = searchDocument(doc, query);
    printJson({ query, count: matches.length, matches });
    return;
  }

  if (cmd === 'add') {
    const text = positional.slice(1).join(' ').trim();
    if (!text) throw new Error('请提供要添加的内容');
    const doc = loadLocalDoc();
    const { doc: next, result } = batchWrite(doc, [
      {
        tab: typeof flags.tab === 'string' ? flags.tab : undefined,
        type: flags.note ? 'note' : 'todo',
        text,
      },
    ]);
    saveLocalDoc(next);
    await notifyDesktop({
      reason: 'cli-add',
      expand: Boolean(flags.expand),
      highlight: Boolean(flags.highlight),
      message: `Agent 新增 1 条${flags.note ? '笔记' : '待办'}到「${result.touchedTabs.join(', ')}」`,
    });
    printJson(result);
    return;
  }

  if (cmd === 'batch') {
    let rawJson = '';
    if (typeof flags.json === 'string') {
      rawJson = flags.json;
    } else if (typeof flags.file === 'string') {
      rawJson = fs.readFileSync(flags.file, 'utf8');
    } else if (!process.stdin.isTTY) {
      rawJson = fs.readFileSync(0, 'utf8');
    } else {
      throw new Error('请通过 --json、--file 或 stdin 提供 JSON 数组');
    }

    const items = JSON.parse(rawJson) as BatchWriteItem[];
    if (!Array.isArray(items)) {
      throw new Error('batch 输入必须是 JSON 数组');
    }

    const doc = loadLocalDoc();
    const { doc: next, result } = batchWrite(doc, items);
    saveLocalDoc(next);
    await notifyDesktop({
      reason: 'cli-batch',
      expand: Boolean(flags.expand),
      highlight: Boolean(flags.highlight),
      message: `Agent 批量写入 ${result.addedCount} 条内容（${result.touchedTabs.join(' / ')}）`,
    });
    printJson(result);
    return;
  }

  if (cmd === 'toggle') {
    const doc = loadLocalDoc();
    const checked = flags.done ? true : flags.undone ? false : undefined;
    const res = toggleTodo(doc, {
      tab: typeof flags.tab === 'string' ? flags.tab : undefined,
      matchText: typeof flags.match === 'string' ? flags.match : undefined,
      lineIndex: typeof flags.line === 'string' ? Number(flags.line) : undefined,
      checked,
    });
    saveLocalDoc(res.doc);
    await notifyDesktop({
      reason: 'cli-toggle',
      message: `${res.checked ? '已完成' : '已取消勾选'}：${res.text}`,
    });
    printJson({
      tabTitle: res.tabTitle,
      lineIndex: res.lineIndex,
      checked: res.checked,
      text: res.text,
    });
    return;
  }

  if (cmd === 'move') {
    if (typeof flags.from !== 'string' || typeof flags.to !== 'string') {
      throw new Error('请指定 --from <源分页> 和 --to <目标分页>');
    }
    const doc = loadLocalDoc();
    const res = moveLineBetweenTabs(doc, {
      fromTab: flags.from,
      toTab: flags.to,
      matchText: typeof flags.match === 'string' ? flags.match : undefined,
      lineIndex: typeof flags.line === 'string' ? Number(flags.line) : undefined,
    });
    saveLocalDoc(res.doc);
    await notifyDesktop({
      reason: 'cli-move',
      message: `已将条目从「${res.fromTitle}」移动到「${res.toTitle}」`,
    });
    printJson({
      movedLine: res.movedLine,
      fromTitle: res.fromTitle,
      toTitle: res.toTitle,
    });
    return;
  }

  if (cmd === 'archive') {
    const doc = loadLocalDoc();
    const { doc: next, result } = archiveCompletedTodos(doc, {
      tab: typeof flags.tab === 'string' ? flags.tab : undefined,
    });
    saveLocalDoc(next);
    await notifyDesktop({
      reason: 'cli-archive',
      message: `已归档 ${result.archivedCount} 条已完成任务`,
    });
    printJson(result);
    return;
  }

  if (cmd === 'tab') {
    const sub = positional[1];
    const doc = loadLocalDoc();
    if (sub === 'create') {
      const title = positional[2];
      if (!title) throw new Error('请提供新分页名称');
      const { doc: next, tab } = createTab(doc, title, `# ${title}\n`);
      saveLocalDoc(next);
      await notifyDesktop({ reason: 'cli-tab-create', message: `已创建分页「${tab.title}」` });
      printJson(tab);
      return;
    }
    if (sub === 'rename') {
      const oldName = positional[2];
      const newName = positional[3];
      if (!oldName || !newName) throw new Error('用法: slip tab rename <旧名称> <新名称>');
      const next = renameTab(doc, oldName, newName);
      saveLocalDoc(next);
      await notifyDesktop({ reason: 'cli-tab-rename' });
      printJson({ ok: true, from: oldName, to: newName });
      return;
    }
    if (sub === 'delete') {
      const target = positional[2];
      if (!target) throw new Error('用法: slip tab delete <名称>');
      const next = deleteTab(doc, target);
      saveLocalDoc(next);
      await notifyDesktop({ reason: 'cli-tab-delete' });
      printJson({ ok: true, deleted: target });
      return;
    }
    throw new Error(`未知 tab 子命令: ${sub}`);
  }

  if (cmd === 'sync') {
    const res = await runLocalGoogleSync();
    printJson({ ok: res.ok, summary: res.summary });
    return;
  }

  throw new Error(`未知命令: ${cmd}，运行 slip --help 查看用法`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
