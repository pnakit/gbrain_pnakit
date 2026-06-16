/**
 * delete_by_source_id (GDPR erasure) against the PGLite engine, in-memory.
 *
 * Covers: dry-run preview (no deletion), real delete + FK cascade, multi-source
 * flagging (a page that also derives from another source is NOT deleted), and
 * idempotency (re-running after deletion is a no-op).
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'bun:test';
import { PGLiteEngine } from '../src/core/pglite-engine.ts';
import type { PageInput } from '../src/core/types.ts';

let engine: PGLiteEngine;

beforeAll(async () => {
  engine = new PGLiteEngine();
  await engine.connect({});
  await engine.initSchema();
});

afterAll(async () => {
  await engine.disconnect();
});

async function reset() {
  for (const t of ['content_chunks', 'links', 'tags', 'raw_data', 'timeline_entries', 'page_versions', 'ingest_log', 'pages']) {
    await (engine as any).db.exec(`DELETE FROM ${t}`);
  }
}

const page = (title: string): PageInput => ({
  type: 'concept',
  title,
  compiled_truth: `Body for ${title}.`,
  timeline: '',
});

beforeEach(async () => {
  await reset();
  // 3 pages. A,B derive only from src1; C derives from src1 AND src2.
  await engine.putPage('comms/a', page('A'));
  await engine.putPage('comms/b', page('B'));
  await engine.putPage('comms/c', page('C'));
  await engine.logIngest({ source_type: 'gmail', source_ref: 'gmail:src1', pages_updated: ['comms/a', 'comms/b', 'comms/c'], summary: 'batch 1' });
  await engine.logIngest({ source_type: 'fireflies', source_ref: 'ff:src2', pages_updated: ['comms/c'], summary: 'batch 2' });
});

describe('deleteBySourceId', () => {
  test('dry-run previews without deleting', async () => {
    const res = await engine.deleteBySourceId('gmail:src1', { dryRun: true });
    expect(res.ingest_rows_matched).toBe(1);
    expect(res.pages_deleted.sort()).toEqual(['comms/a', 'comms/b']);
    expect(res.flagged_multi_source).toEqual(['comms/c']);
    // Nothing actually removed.
    expect(await engine.getPage('comms/a')).not.toBeNull();
    expect(await engine.getPage('comms/c')).not.toBeNull();
  });

  test('real run deletes single-source pages, flags multi-source, keeps the rest', async () => {
    const res = await engine.deleteBySourceId('gmail:src1', {});
    expect(res.pages_deleted.sort()).toEqual(['comms/a', 'comms/b']);
    expect(res.flagged_multi_source).toEqual(['comms/c']);

    // A and B gone; C survives (also from src2).
    expect(await engine.getPage('comms/a')).toBeNull();
    expect(await engine.getPage('comms/b')).toBeNull();
    expect(await engine.getPage('comms/c')).not.toBeNull();

    // src1 ingest rows removed; src2 row remains.
    const log = await engine.getIngestLog({ limit: 50 });
    expect(log.some(l => l.source_ref === 'gmail:src1')).toBe(false);
    expect(log.some(l => l.source_ref === 'ff:src2')).toBe(true);
  });

  test('FK cascade removes a deleted page child rows', async () => {
    // Seed a real chunk on comms/a (putPage alone does not chunk).
    await engine.upsertChunks('comms/a', [
      { chunk_index: 0, chunk_text: 'hello', chunk_source: 'compiled_truth' },
    ]);
    const before = await (engine as any).db.query('SELECT count(*)::int AS n FROM content_chunks');
    expect(before.rows[0].n).toBe(1);

    await engine.deleteBySourceId('gmail:src1', {});

    // comms/a was deleted -> its chunk cascaded away (not orphaned).
    const after = await (engine as any).db.query('SELECT count(*)::int AS n FROM content_chunks');
    expect(after.rows[0].n).toBe(0);
  });

  test('idempotent: re-running after erasure is a no-op', async () => {
    await engine.deleteBySourceId('gmail:src1', {});
    const again = await engine.deleteBySourceId('gmail:src1', {});
    expect(again.ingest_rows_matched).toBe(0);
    expect(again.pages_deleted).toEqual([]);
    expect(again.flagged_multi_source).toEqual([]);
  });

  test('unknown source_ref matches nothing', async () => {
    const res = await engine.deleteBySourceId('nope:does-not-exist', {});
    expect(res.ingest_rows_matched).toBe(0);
    expect(res.pages_deleted).toEqual([]);
  });
});
