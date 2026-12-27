import test from 'node:test';
import assert from 'node:assert/strict';
import {
  archiveCompletedTodos,
  batchWrite,
  createDefaultDocument,
  extractAllTodos,
  mergeDocuments,
  moveLineBetweenTabs,
  searchDocument,
  toggleTodo,
} from './index.js';

test('batchWrite, toggleTodo, archiveCompletedTodos, moveLineBetweenTabs, searchDocument', () => {
  let doc = createDefaultDocument();

  // Batch write across existing and new tabs
  const batchRes = batchWrite(doc, [
    { tab: '今日', type: 'todo', text: '买咖啡豆' },
    { tab: '今日', type: 'note', text: '记得顺路取快递' },
    { tab: '购物', type: 'todo', text: 'USB-C 线', createTabIfMissing: true },
  ]);
  doc = batchRes.doc;
  assert.equal(batchRes.result.addedCount, 3);
  assert.deepEqual(batchRes.result.createdTabs, ['购物']);

  // Search
  const matches = searchDocument(doc, '咖啡豆');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].isTodo, true);

  // Toggle todo
  const toggled = toggleTodo(doc, { tab: '今日', matchText: '买咖啡豆', checked: true });
  doc = toggled.doc;
  assert.equal(toggled.checked, true);

  // Move line between tabs
  const moved = moveLineBetweenTabs(doc, {
    fromTab: '今日',
    toTab: '工作',
    matchText: '顺路取快递',
  });
  doc = moved.doc;
  assert.equal(moved.toTitle, '工作');
  assert.equal(searchDocument(doc, '顺路取快递')[0].tabTitle, '工作');

  // Archive completed todos
  const archived = archiveCompletedTodos(doc);
  doc = archived.doc;
  assert.equal(archived.result.archivedCount, 1);
  assert.equal(archived.result.archiveTabTitle, '已完成');

  // Open todos should not include archived item
  const openTodos = extractAllTodos(doc, true);
  assert.equal(openTodos.some((t) => t.text.includes('买咖啡豆')), false);
});

test('mergeDocuments uses tab-level LWW', () => {
  const base = createDefaultDocument();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.tabs[0].content = 'Local newer edit';
  local.tabs[0].updatedAt = '2026-12-27T12:00:00.000Z';

  remote.tabs[1].content = 'Remote newer edit';
  remote.tabs[1].updatedAt = '2026-12-27T12:05:00.000Z';
  remote.updatedAt = '2026-12-27T12:05:00.000Z';

  const merged = mergeDocuments(local, remote);
  assert.equal(merged.tabs.find((t) => t.id === base.tabs[0].id)?.content, 'Local newer edit');
  assert.equal(merged.tabs.find((t) => t.id === base.tabs[1].id)?.content, 'Remote newer edit');
});
