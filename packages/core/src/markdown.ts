import { SearchMatch, SlipDocument, SlipTab, TodoItem } from './types.js';

const TODO_REGEX = /^(\s*[-*]\s+)\[([ xX])\]\s+(.*)$/;

export function parseTodoLine(line: string): { prefix: string; checked: boolean; text: string } | null {
  const match = line.match(TODO_REGEX);
  if (!match) return null;
  return {
    prefix: match[1],
    checked: match[2].toLowerCase() === 'x',
    text: match[3],
  };
}

export function formatTodoLine(text: string, checked = false): string {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  return `- [${checked ? 'x' : ' '}] ${clean}`;
}

export function extractTodosFromTab(tab: SlipTab): TodoItem[] {
  const lines = tab.content.split(/\r?\n/);
  const items: TodoItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parsed = parseTodoLine(lines[i]);
    if (parsed) {
      items.push({
        tabId: tab.id,
        tabTitle: tab.title,
        lineIndex: i,
        text: parsed.text,
        checked: parsed.checked,
        rawLine: lines[i],
      });
    }
  }
  return items;
}

export function extractAllTodos(doc: SlipDocument, onlyOpen = false): TodoItem[] {
  const result: TodoItem[] = [];
  for (const tab of [...doc.tabs].sort((a, b) => a.order - b.order)) {
    const items = extractTodosFromTab(tab);
    for (const item of items) {
      if (!onlyOpen || !item.checked) {
        result.push(item);
      }
    }
  }
  return result;
}

export function toggleTodoAtLine(content: string, lineIndex: number, forceChecked?: boolean): { content: string; checked: boolean } {
  const lines = content.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) {
    throw new Error(`Line index ${lineIndex} out of range`);
  }
  const parsed = parseTodoLine(lines[lineIndex]);
  if (!parsed) {
    throw new Error(`Line ${lineIndex} is not a markdown checkbox item`);
  }
  const nextChecked = forceChecked !== undefined ? forceChecked : !parsed.checked;
  lines[lineIndex] = `${parsed.prefix}[${nextChecked ? 'x' : ' '}] ${parsed.text}`;
  return {
    content: lines.join('\n'),
    checked: nextChecked,
  };
}

export function searchDocument(doc: SlipDocument, query: string): SearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches: SearchMatch[] = [];
  for (const tab of [...doc.tabs].sort((a, b) => a.order - b.order)) {
    const lines = tab.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.toLowerCase().includes(q)) {
        const parsed = parseTodoLine(line);
        matches.push({
          tabId: tab.id,
          tabTitle: tab.title,
          lineIndex: i,
          line,
          isTodo: Boolean(parsed),
          checked: parsed?.checked,
        });
      }
    }
  }
  return matches;
}

export function appendLines(content: string, newLines: string[]): string {
  const cleaned = newLines.filter((l) => l.trim().length > 0);
  if (cleaned.length === 0) return content;
  const trimmedEnd = content.replace(/\s+$/, '');
  if (!trimmedEnd) {
    return cleaned.join('\n') + '\n';
  }
  return `${trimmedEnd}\n${cleaned.join('\n')}\n`;
}
