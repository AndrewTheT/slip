import { SlipDocument } from './types.js';
import { extractAllTodos, extractTodosFromTab, formatTodoLine } from './markdown.js';
import { appendLines } from './markdown.js';
import { cloneDoc, nowIso } from './operations.js';

const TASKS_API = 'https://tasks.googleapis.com/tasks/v1';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

export interface TasksSyncSummary {
  listsSynced: number;
  pushedToTasks: number;
  pulledFromTasks: number;
  updatedStatus: number;
}

export interface CalendarSyncSummary {
  eventsCreated: number;
  eventsSkipped: number;
  eventsPulled: number;
}

async function googleFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google API error (${res.status}): ${text || res.statusText}`);
  }
  return res;
}

/**
 * Syncs Slip markdown checkboxes with Google Tasks lists named "Slip - <TabTitle>".
 */
export async function syncWithGoogleTasks(
  doc: SlipDocument,
  accessToken: string
): Promise<{ doc: SlipDocument; summary: TasksSyncSummary }> {
  const next = cloneDoc(doc);
  const listsRes = await googleFetch(`${TASKS_API}/users/@me/lists?maxResults=100`, accessToken);
  const listsData = (await listsRes.json()) as { items?: Array<{ id: string; title: string }> };
  const existingLists = listsData.items ?? [];

  const summary: TasksSyncSummary = {
    listsSynced: 0,
    pushedToTasks: 0,
    pulledFromTasks: 0,
    updatedStatus: 0,
  };

  for (const tab of next.tabs) {
    const listTitle = `Slip - ${tab.title}`;
    let taskList = existingLists.find((l) => l.title === listTitle);
    const localTodos = extractTodosFromTab(tab);

    if (!taskList && localTodos.length === 0) continue;

    if (!taskList) {
      const createListRes = await googleFetch(`${TASKS_API}/users/@me/lists`, accessToken, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: listTitle }),
      });
      taskList = (await createListRes.json()) as { id: string; title: string };
      existingLists.push(taskList);
    }

    summary.listsSynced++;

    const tasksRes = await googleFetch(
      `${TASKS_API}/lists/${encodeURIComponent(taskList.id)}/tasks?showCompleted=true&showHidden=true&maxResults=100`,
      accessToken
    );
    const tasksData = (await tasksRes.json()) as {
      items?: Array<{ id: string; title?: string; status?: 'needsAction' | 'completed' }>;
    };
    const remoteTasks = tasksData.items ?? [];
    const remoteByTitle = new Map(remoteTasks.map((t) => [(t.title ?? '').trim(), t]));

    // Push local todos to Google Tasks / reconcile status
    for (const todo of localTodos) {
      const key = todo.text.trim();
      const remote = remoteByTitle.get(key);
      const desiredStatus = todo.checked ? 'completed' : 'needsAction';

      if (!remote) {
        await googleFetch(`${TASKS_API}/lists/${encodeURIComponent(taskList.id)}/tasks`, accessToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: key, status: desiredStatus }),
        });
        summary.pushedToTasks++;
      } else if (remote.status !== desiredStatus) {
        await googleFetch(
          `${TASKS_API}/lists/${encodeURIComponent(taskList.id)}/tasks/${encodeURIComponent(remote.id)}`,
          accessToken,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: desiredStatus }),
          }
        );
        summary.updatedStatus++;
      }
    }

    // Pull new remote tasks that don't exist in Slip yet
    const localTexts = new Set(localTodos.map((t) => t.text.trim()));
    const toAppend: string[] = [];
    for (const remote of remoteTasks) {
      const title = (remote.title ?? '').trim();
      if (!title || localTexts.has(title)) continue;
      toAppend.push(formatTodoLine(title, remote.status === 'completed'));
      summary.pulledFromTasks++;
    }

    if (toAppend.length > 0) {
      tab.content = appendLines(tab.content, toAppend);
      tab.updatedAt = nowIso();
      next.updatedAt = tab.updatedAt;
    }
  }

  return { doc: next, summary };
}

/**
 * Parses a datetime prefix from a todo line, e.g.:
 *   "2026-12-28 15:00 团队评审"
 *   "[2026-12-28 15:00] 团队评审"
 *   "2026-12-28 体检" (all-day)
 */
export function parseScheduledTodo(text: string): {
  title: string;
  date: string;
  time?: string;
} | null {
  const match = text.match(/^\[?(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}))?\]?\s+(.+)$/);
  if (!match) return null;
  return {
    date: match[1],
    time: match[2],
    title: match[3].trim(),
  };
}

/**
 * Two-way sync between Slip scheduled todos and Google Calendar:
 * 1) Pushes open todos that contain YYYY-MM-DD (and optional HH:MM) to Google Calendar.
 * 2) Pulls upcoming 7 days of Google Calendar events into the "日程" tab (deduplicated).
 */
export async function syncScheduledTodosToCalendar(
  doc: SlipDocument,
  accessToken: string,
  calendarId = 'primary'
): Promise<{ doc: SlipDocument; summary: CalendarSyncSummary }> {
  const next = cloneDoc(doc);
  const openTodos = extractAllTodos(next, true);
  const summary: CalendarSyncSummary = { eventsCreated: 0, eventsSkipped: 0, eventsPulled: 0 };

  for (const todo of openTodos) {
    const parsed = parseScheduledTodo(todo.text);
    if (!parsed) continue;

    const slipKey = `${todo.tabId}:${parsed.date}:${parsed.time ?? 'allday'}:${parsed.title}`.slice(0, 120);

    // Check if event with this slipKey already exists
    const existingRes = await googleFetch(
      `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?privateExtendedProperty=${encodeURIComponent(`slipKey=${slipKey}`)}&maxResults=1`,
      accessToken
    );
    const existingData = (await existingRes.json()) as { items?: Array<{ id: string }> };
    if (existingData.items && existingData.items.length > 0) {
      summary.eventsSkipped++;
      continue;
    }

    let start: Record<string, string>;
    let end: Record<string, string>;

    if (parsed.time) {
      const startDt = new Date(`${parsed.date}T${parsed.time}:00`);
      const endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
      start = { dateTime: startDt.toISOString() };
      end = { dateTime: endDt.toISOString() };
    } else {
      start = { date: parsed.date };
      const nextDay = new Date(`${parsed.date}T00:00:00Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      end = { date: nextDay.toISOString().slice(0, 10) };
    }

    await googleFetch(`${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: `[Slip · ${todo.tabTitle}] ${parsed.title}`,
        description: `Synced from Slip tab "${todo.tabTitle}".`,
        start,
        end,
        extendedProperties: {
          private: { slipKey },
        },
      }),
    });
    summary.eventsCreated++;
  }

  // Pull upcoming 7 days events from Google Calendar into "日程" tab
  const now = new Date();
  const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const pullRes = await googleFetch(
    `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?timeMin=${encodeURIComponent(
      now.toISOString()
    )}&timeMax=${encodeURIComponent(weekLater.toISOString())}&singleEvents=true&orderBy=startTime&maxResults=50`,
    accessToken
  );
  const pullData = (await pullRes.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      extendedProperties?: { private?: { slipKey?: string } };
    }>;
  };

  const incomingEvents = (pullData.items ?? []).filter(
    (ev) => ev.summary && !ev.extendedProperties?.private?.slipKey
  );

  if (incomingEvents.length > 0) {
    let calTab = next.tabs.find((t) => t.title === '日程');
    const existingAllText = next.tabs.map((t) => t.content).join('\n');
    const toAppend: string[] = [];

    for (const ev of incomingEvents) {
      const dateStr = ev.start?.dateTime
        ? `${ev.start.dateTime.slice(0, 10)} ${ev.start.dateTime.slice(11, 16)}`
        : ev.start?.date ?? '';
      if (!dateStr) continue;
      const lineText = `${dateStr} ${ev.summary!.trim()}`;
      if (existingAllText.includes(lineText)) continue;
      toAppend.push(formatTodoLine(lineText, false));
      summary.eventsPulled++;
    }

    if (toAppend.length > 0) {
      const ts = nowIso();
      if (!calTab) {
        const maxOrder = next.tabs.reduce((acc, t) => Math.max(acc, t.order), -1);
        calTab = {
          id: 'tab_calendar',
          title: '日程',
          content: '# 日程\n',
          order: maxOrder + 1,
          createdAt: ts,
          updatedAt: ts,
        };
        next.tabs.push(calTab);
      }
      calTab.content = appendLines(calTab.content, toAppend);
      calTab.updatedAt = ts;
      next.updatedAt = ts;
    }
  }

  return { doc: next, summary };
}
