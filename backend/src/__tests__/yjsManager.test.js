/**
 * yjsManager.test.js — tests for services/yjsManager.js
 * Mocks PostgreSQL — no real DB needed.
 *
 * Note: Yjs is a singleton ESM module that warns when imported twice in
 * the same process. We use a single Y import and share it across tests
 * instead of resetModules, which avoids the "already imported" warning.
 */

const mockQuery = jest.fn();
jest.mock('../config/db', () => ({ query: mockQuery }));

// Import once for the whole suite
const Y       = require('yjs');
const manager = require('../services/yjsManager');

beforeEach(() => {
  mockQuery.mockReset();
  // Default: DB returns no stored state (fresh room)
  mockQuery.mockResolvedValue({ rows: [{ yjs_state: null }] });

  // Clear manager state between tests
  manager.docs.clear();
  manager.pending.clear();
  for (const t of manager.saveTimers.values()) clearTimeout(t);
  manager.saveTimers.clear();
});

// ── 1. Creates Y.Doc for new room ────────────────────────────────────────────
test('getOrCreateDoc returns Y.Doc for new room', async () => {
  const doc = await manager.getOrCreateDoc('room-new');
  expect(doc).toBeDefined();
  expect(typeof doc.getText).toBe('function');
});

// ── 2. Race condition: concurrent calls return same instance ─────────────────
test('concurrent getOrCreateDoc calls return same Y.Doc instance', async () => {
  const [doc1, doc2] = await Promise.all([
    manager.getOrCreateDoc('room-race'),
    manager.getOrCreateDoc('room-race'),
  ]);
  expect(doc1).toBe(doc2);                     // exact same object
  expect(mockQuery).toHaveBeenCalledTimes(1);  // only one DB hit
});

// ── 3. Second sequential call served from cache ───────────────────────────────
test('second getOrCreateDoc call skips DB (already cached)', async () => {
  await manager.getOrCreateDoc('room-cached');
  mockQuery.mockClear();

  await manager.getOrCreateDoc('room-cached');
  expect(mockQuery).not.toHaveBeenCalled();
});

// ── 4. getText returns '' for unknown room ────────────────────────────────────
test('getText returns empty string for unknown room', () => {
  expect(manager.getText('room-unknown')).toBe('');
});

// ── 5. applyUpdate + getText roundtrip ───────────────────────────────────────
test('applyUpdate reflects content in getText', async () => {
  await manager.getOrCreateDoc('room-text');

  // Build update from a temp doc
  const tmpDoc = new Y.Doc();
  const ytext  = tmpDoc.getText('monaco');
  let captured;
  tmpDoc.on('update', (u) => { captured = u; });
  ytext.insert(0, 'hello world');

  manager.applyUpdate('room-text', captured);
  expect(manager.getText('room-text')).toBe('hello world');
});

// ── 6. encodeState returns null for unloaded room ────────────────────────────
test('encodeState returns null for room not loaded', () => {
  expect(manager.encodeState('room-ghost')).toBeNull();
});

// ── 7. encodeState returns Uint8Array for loaded room ────────────────────────
test('encodeState returns Uint8Array for loaded room', async () => {
  await manager.getOrCreateDoc('room-encode');
  const state = manager.encodeState('room-encode');
  expect(state).toBeInstanceOf(Uint8Array);
});

test('a failed load cannot replace saved work and a later join retries the read', async () => {
  const original = new Y.Doc();
  original.getText('monaco').insert(0, 'const total = 42;');
  mockQuery.mockRejectedValueOnce(new Error('connection interrupted'))
    .mockResolvedValueOnce({ rows: [{ yjs_state: Buffer.from(Y.encodeStateAsUpdate(original)) }] });

  await expect(manager.getOrCreateDoc('inventory')).rejects.toThrow('connection interrupted');
  expect(manager.encodeState('inventory')).toBeNull();
  await manager.persistAll();
  expect(mockQuery).toHaveBeenCalledTimes(1);
  await manager.getOrCreateDoc('inventory');
  expect(manager.getText('inventory')).toBe('const total = 42;');
});

test('background save survives a temporary database failure and retries the latest edits', async () => {
  jest.useFakeTimers();
  const timer = jest.spyOn(global, 'setTimeout');
  try {
    const doc = await manager.getOrCreateDoc('inventory');
    doc.getText('monaco').insert(0, '7');
    manager.scheduleSave('inventory');
    mockQuery.mockRejectedValueOnce(new Error('connection interrupted'));
    await timer.mock.lastCall[0]();
    doc.getText('monaco').insert(1, ' * 6');
    await timer.mock.lastCall[0]();
    const saved = new Y.Doc();
    Y.applyUpdate(saved, mockQuery.mock.lastCall[1][0]);
    expect(saved.getText('monaco').toString()).toBe('7 * 6');
  } finally {
    timer.mockRestore();
    jest.useRealTimers();
  }
});

test('shutdown flush reports a failed write and can be retried', async () => {
  await manager.getOrCreateDoc('inventory');
  mockQuery.mockRejectedValueOnce(new Error('database unavailable'));
  await expect(manager.persistAll()).rejects.toThrow('database unavailable');
  await manager.persistAll();
  expect(manager.saveTimers.size).toBe(0);
});

test('continuous edits do not postpone the first five-second checkpoint', async () => {
  jest.useFakeTimers();
  try {
    await manager.getOrCreateDoc('typing');
    manager.scheduleSave('typing');
    await jest.advanceTimersByTimeAsync(4000);
    manager.scheduleSave('typing');
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockQuery).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});

test('overlapping flushes commit in order and acknowledge only the edits each contains', async () => {
  await manager.getOrCreateDoc('order');
  const author = new Y.Doc();
  const ackA = jest.fn();
  const ackB = jest.fn();
  let release;
  mockQuery.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  author.getText('monaco').insert(0, 'a');
  manager.applyUpdate('order', Y.encodeStateAsUpdate(author), ackA);
  const first = manager.persistDoc('order');
  author.getText('monaco').insert(1, 'b');
  manager.applyUpdate('order', Y.encodeStateAsUpdate(author), ackB);
  const second = manager.persistDoc('order');
  await new Promise(resolve => setImmediate(resolve));
  expect(mockQuery).toHaveBeenCalledTimes(2); // initial read and first write
  expect(ackA).not.toHaveBeenCalled();
  expect(ackB).not.toHaveBeenCalled();
  release({ rowCount: 1 });
  await Promise.all([first, second]);
  expect(ackA).toHaveBeenCalledWith('saved');
  expect(ackB).toHaveBeenCalledWith('saved');
  const restored = new Y.Doc();
  Y.applyUpdate(restored, mockQuery.mock.lastCall[1][0]);
  expect(restored.getText('monaco').toString()).toBe('ab');
});

test('failed database write asks the editor to retry', async () => {
  await manager.getOrCreateDoc('failure');
  const ack = jest.fn();
  const author = new Y.Doc();
  author.getText('monaco').insert(0, 'pending');
  manager.applyUpdate('failure', Y.encodeStateAsUpdate(author), ack);
  mockQuery.mockRejectedValueOnce(new Error('write failed'));
  await expect(manager.persistDoc('failure')).rejects.toThrow('write failed');
  expect(ack.mock.calls).toEqual([['retry']]);
  await manager.persistDoc('failure');
});
