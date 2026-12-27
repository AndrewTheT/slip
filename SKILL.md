---
name: slip
description: Read, organize, and batch-write desktop sticky notes and todos in Slip (with Google Drive, Google Tasks, and Google Calendar sync). Use when the user dictates tasks via voice, asks to capture action items from a long conversation, wants a briefing of open todos, or wants notes organized/archived in Slip.
---

# Slip Agent Skill

Slip is the user's minimalist desktop paper note & todo panel (`~/.slip/data.json`), accessible via **MCP tools (`slip_*`)** or the **CLI (`slip`)**.

## Best Practices for Voice & Long-Conversation Capture

When the user dumps many tasks via voice or asks you to extract action items from a long chat:

1. **Inspect existing tabs first**: Call `slip_list_tabs` (or `slip tabs`) before writing. Route tasks into existing tabs (e.g., `今日`, `工作`, `灵感`) rather than creating fragmented duplicate tabs.
2. **Distill & clean up**: Strip filler words from voice transcripts and turn each task into a crisp verb-first action item.
3. **Separate todos from notes**:
   - Actionable items -> `type: "todo"` (`- [ ] ...`)
   - Reference info, ideas, meeting context -> `type: "note"`
4. **Use exact date/time prefixes for calendar items**: If the user mentions a scheduled meeting or deadline that belongs on Google Calendar, format the todo text starting with `YYYY-MM-DD HH:MM ` (or `YYYY-MM-DD ` for all-day), e.g.:
   - `2026-12-28 15:00 产品需求评审`
   Slip will automatically push it to Google Calendar without creating duplicates.
5. **Always batch multiple items**: When adding 2+ items (e.g., 10 tasks from a voice memo), use **`slip_batch_write`** (or `slip batch --json '...'`) in a **single call** instead of calling `add` in a loop.
6. **Desktop wake-up**: Only pass `expandDesktop: true` / `highlightDesktop: true` (CLI: `--expand --highlight`) when adding urgent or high-priority reminders that the user should notice immediately on their desktop.
7. **Sync when appropriate**: After major batch updates, you may call `slip_sync_google` (CLI: `slip sync`) if the user has connected Google sync.

## CLI Quick Reference

```bash
slip tabs
slip todos
slip search "关键词"
slip batch --json '[{"tab":"今日","type":"todo","text":"买咖啡豆"},{"tab":"工作","type":"todo","text":"2026-12-28 15:00 对需求"}]' --expand --highlight
slip toggle --tab "今日" --match "买咖啡豆" --done
slip move --from "灵感" --to "工作" --match "自动化脚本"
slip archive
slip sync
```
