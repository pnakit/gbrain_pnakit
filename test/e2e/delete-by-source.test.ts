/**
 * E2E: delete_by_source_id against real Postgres+pgvector.
 *
 * The postgres-engine bind path for jsonb_exists + `= ANY($array)` is
 * structurally different from PGLite's, so the cascade + multi-source flagging
 * gets its own real-DB coverage. Skips gracefully when DATABASE_URL is unset.
 *
 * Run: DATABASE_URL=... bun test test/e2e/delete-by-source.test.ts
 */
import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'bun:test';
import { hasDatabase, setupDB, teardownDB, getEngine, getConn } from './helpers.ts';
import type { PageInput } from '../../src/core/types.ts';

const skip = !hasDatabase();
const describeE2E = skip ? describe.skip : describe;

const page = (title: string): PageInput => ({
  type: 'concept', title, compiled_truth: `Body for ${title}.`, timeline: '',
});

describeE2E('E2E delete_by_source_id (Postgres)', () => {
  beforeAll(async () => { await setupDB(); });
  afterAll(async () => { await teardownDB(); });

  beforeEach(async () => {
    const sql = getConn();
    for (const t of ['content_chunks', 'links', 'tags', 'raw_data', 'timeline_entries', 'page_versions', 'ingest_log', 'pages']) {
      await sql.unsafe(`DELETE FROM ${t}`);
    }
    const engine = getEngine();
    await engine.putPage('comms/a', page('A'));
    await engine.putPage('comms/b', page('B'));
    await engine.putPage('comms/c', page('C'));
    await engine.logIngest({ source_type: 'gmail', source_ref: 'gmail:src1', pages_updated: ['comms/a', 'comms/b', 'comms/c'], summary: 'b1' });
    await engine.logIngest({ source_type: 'fireflies', source_ref: 'ff:src2', pages_updated: ['comms/c'], summary: 'b2' });
  });

  test('dry-run previews, deletes nothing', async () => {
    const res = await getEngine().deleteBySourceId('gmail:src1', { dryRun: true });
    expect(res.pages_deleted.sort()).toEqual(['comms/a', 'comms/b']);
    expect(res.flagged_multi_source).toEqual(['comms/c']);
    expect(await getEngine().getPage('comms/a')).not.toBeNull();
  });

  test('real run deletes single-source, flags multi-source, cascades chunks', async () => {
    const engine = getEngine();
    await engine.upsertChunks('comms/a', [{ chunk_index: 0, chunk_text: 'hi', chunk_source: 'compiled_truth' }]);

    const res = await engine.deleteBySourceId('gmail:src1', {});
    expect(res.pages_deleted.sort()).toEqual(['comms/a', 'comms/b']);
    expect(res.flagged_multi_source).toEqual(['comms/c']);

    expect(await engine.getPage('comms/a')).toBeNull();
    expect(await engine.getPage('comms/c')).not.toBeNull();

    const sql = getConn();
    const chunks = await sql`SELECT count(*)::int AS n FROM content_chunks`;
    expect(chunks[0].n).toBe(0); // cascaded away with comms/a

    const log = await engine.getIngestLog({ limit: 50 });
    expect(log.some(l => l.source_ref === 'gmail:src1')).toBe(false);
    expect(log.some(l => l.source_ref === 'ff:src2')).toBe(true);
  });

  test('idempotent re-run is a no-op', async () => {
    await getEngine().deleteBySourceId('gmail:src1', {});
    const again = await getEngine().deleteBySourceId('gmail:src1', {});
    expect(again.ingest_rows_matched).toBe(0);
    expect(again.pages_deleted).toEqual([]);
  });
});
