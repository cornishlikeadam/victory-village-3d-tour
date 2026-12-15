// 3D tour checklist API. Uses an in-memory store only; never touches the production Blob store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTour3dHandler } from '../api/tour3d.ts';
import { Tour3dConflict } from '../server/tour3d-store.ts';
import type { Tour3dStore } from '../server/tour3d-store.ts';
import type { TourState } from '../src/lib/tour3d.ts';
import { allowedChecks, mergeTourUpdate, emptyTourState, normalizeTourState, validateTourUpdate } from '../src/lib/tour3d.ts';

const KEY = 'tour3d-test-key-0123456789abcdef';

function memoryStore(initial?: TourState) {
  let row: { data: TourState; etag: string } | null = initial ? { data: initial, etag: 'e0' } : null;
  let n = 0;
  const store: Tour3dStore & { row: () => typeof row; writes: number } = {
    writes: 0,
    row: () => row,
    read: async () => (row ? { data: structuredClone(row.data), etag: row.etag } : null),
    write: async (data, etag) => {
      if ((row?.etag ?? undefined) !== etag) throw new Tour3dConflict('changed');
      n += 1; store.writes += 1;
      row = { data: structuredClone(data), etag: `e${n}` };
    },
  };
  return store;
}

async function call(handler: ReturnType<typeof createTour3dHandler>, opts: { method?: string; key?: string; body?: unknown; contentType?: string }) {
  const out: { status: number; body: any; headers: Record<string, string> } = { status: 0, body: undefined, headers: {} };
  const headers: Record<string, string> = { 'content-type': opts.contentType ?? 'application/json' };
  if (opts.key !== undefined) headers['x-edit-key'] = opts.key;
  const req = { method: opts.method ?? 'POST', headers, query: {}, body: opts.body };
  const res = {
    setHeader(k: string, v: string) { out.headers[k.toLowerCase()] = v; },
    status(code: number) { out.status = code; return this; },
    json(data: unknown) { out.body = JSON.parse(JSON.stringify(data)); return this; },
  };
  await handler(req as any, res as any);
  return out;
}

test('GET is public and returns an empty state when nothing is stored', async () => {
  const handler = createTour3dHandler(memoryStore(), () => KEY);
  const r = await call(handler, { method: 'GET' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.items, {});
});

test('POST without the right edit key is rejected and nothing is written', async () => {
  const store = memoryStore();
  const handler = createTour3dHandler(store, () => KEY);
  for (const key of [undefined, '', 'wrong-key-wrong-key-wrong-key-00']) {
    const r = await call(handler, { key, body: { itemId: '2106', checks: { door: true } } });
    assert.equal(r.status, 401);
  }
  // A short server key is never accepted, even when the caller sends the same short value.
  const weak = await call(createTour3dHandler(store, () => 'short'), { key: 'short', body: { itemId: '2106', checks: { door: true } } });
  assert.equal(weak.status, 401);
  assert.equal(store.writes, 0);
});

test('unknown or malformed items are rejected', async () => {
  const store = memoryStore();
  const handler = createTour3dHandler(store, () => KEY);
  for (const itemId of ['9999', 'sail-9', 'Sail-1', '../etc', 'x'.repeat(41), 42]) {
    const r = await call(handler, { key: KEY, body: { itemId, checks: { door: true } } });
    assert.equal(r.status, 400, `itemId ${String(itemId)}`);
  }
  assert.equal(store.writes, 0);
});

test('check keys that do not belong to the item are rejected', async () => {
  const store = memoryStore();
  const handler = createTour3dHandler(store, () => KEY);
  // 'model' is derived from the live room record, never stored.
  for (const body of [
    { itemId: '2106', checks: { model: true } },
    { itemId: '2106', checks: { scan: true } },
    { itemId: 'sail-1-100', checks: { door: true } },
    { itemId: 'sail-1-100', checks: { scan: 'yes' } },
    { itemId: 'sail-2', checks: { video: true } },
    { itemId: 'sail-1-100', skip: true },
    { itemId: 'sail-1-100', note: 'Public field notes are unsupported' },
    { itemId: 'sail-1-100', checks: { scan: true }, extra: 1 },
  ]) {
    const r = await call(handler, { key: KEY, body });
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  assert.equal(store.writes, 0);
  // The cab photo is a floor-1-only elevator check.
  assert.ok(allowedChecks('sail-1-elevator-4')?.some((c) => c.key === 'inside'));
  assert.ok(!allowedChecks('sail-2-elevator-1')?.some((c) => c.key === 'inside'));
  assert.equal((await call(handler, { key: KEY, body: { itemId: 'sail-2-elevator-1', checks: { inside: true } } })).status, 400);
});

test('a POST merges into one item and keeps every other item', async () => {
  const store = memoryStore();
  const handler = createTour3dHandler(store, () => KEY);
  assert.equal((await call(handler, { key: KEY, body: { itemId: 'sail-1-100', checks: { scan: true } } })).status, 200);
  assert.equal((await call(handler, { key: KEY, body: { itemId: '2106', checks: { door: true } } })).status, 200);
  assert.equal((await call(handler, { key: KEY, body: JSON.stringify({ itemId: 'sail-1-100', checks: { photos: true } }) })).status, 200);
  const r = await call(handler, { key: KEY, body: { itemId: 'sail-1', checks: { traced: true } } });
  assert.equal(r.status, 200);
  const items = store.row()!.data.items;
  assert.deepEqual(items['sail-1-100'].checks, { scan: true, photos: true });
  assert.deepEqual(items['2106'].checks, { door: true });
  assert.deepEqual(items['sail-1'].checks, { traced: true });
  assert.deepEqual(r.body.data.items, items);
});

test('a simultaneous save is retried and merged instead of overwriting', async () => {
  const store = memoryStore();
  const handler = createTour3dHandler(store, () => KEY);
  await call(handler, { key: KEY, body: { itemId: '2106', checks: { door: true } } });
  // Someone else writes between this request's read and write.
  const realRead = store.read;
  let raced = false;
  store.read = async () => {
    const snapshot = await realRead();
    if (!raced) {
      raced = true;
      await store.write(mergeTourUpdate(snapshot!.data, { itemId: 'sail-1-100', checks: { scan: true } }), snapshot!.etag);
    }
    return snapshot;
  };
  const r = await call(handler, { key: KEY, body: { itemId: 'sail-1-101', checks: { height: true } } });
  assert.equal(r.status, 200);
  const items = store.row()!.data.items;
  assert.equal(items['2106'].checks.door, true);
  assert.equal(items['sail-1-100'].checks.scan, true);
  assert.equal(items['sail-1-101'].checks.height, true);
});

test('other methods get 405, oversize bodies 413, and storage errors stay generic', async () => {
  const handler = createTour3dHandler(memoryStore(), () => KEY);
  assert.equal((await call(handler, { method: 'DELETE', key: KEY })).status, 405);
  assert.equal((await call(handler, { key: KEY, body: 'x'.repeat(20_001) })).status, 413);
  const broken = createTour3dHandler({
    read: async () => { throw new Error('https://secret.blob.vercel-storage.com/vv-tour3d/state.json token=abc'); },
    write: async () => {},
  }, () => KEY);
  const r = await call(broken, { method: 'GET' });
  assert.equal(r.status, 503);
  assert.doesNotMatch(JSON.stringify(r.body), /blob|token|https?:/i);
});

test('staff rooms can be skipped; stored state is cleaned on read', () => {
  const staff = validateTourUpdate({ itemId: 'sail-1-103', skip: true });
  const next = mergeTourUpdate(emptyTourState(), staff, '2026-12-14T00:00:00Z');
  assert.equal(next.items['sail-1-103'].skip, true);
  const cleaned = normalizeTourState({ items: { ...next.items, '9999': { checks: { door: true } }, '2106': { checks: { door: true, model: true, bogus: true } } }, updatedAt: 'x' });
  assert.equal(cleaned.items['9999'], undefined);
  assert.deepEqual(cleaned.items['2106'].checks, { door: true });
});
