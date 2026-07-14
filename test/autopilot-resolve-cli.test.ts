/**
 * Tests for resolveGbrainCliPath() — picks the right executable to supervise
 * as the Minions worker child. Codex caught that the earlier plan's use of
 * process.execPath is wrong on source installs (points at the Bun runtime,
 * not `gbrain`).
 *
 * A candidate must also EXIST. Under `bun build --compile`, argv[1] is a path
 * INSIDE the bundle — `/$bunfs/root/gbrain` — which passes every name check
 * and is not a file. Returning it made spawn() raise ENOENT, which killed
 * autopilot on startup; systemd restarted it every 10s for 27 days.
 */

import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { resolveGbrainCliPath } from '../src/commands/autopilot.ts';

let dir: string;
let realBinary: string;
let realSource: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'gbrain-resolve-'));
  realBinary = join(dir, 'gbrain');
  realSource = join(dir, 'cli.ts');
  writeFileSync(realBinary, '#!/bin/sh\n');
  writeFileSync(realSource, '// entry\n');
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Run body with argv[1] set, always restoring it. */
function withArgv1<T>(value: string, body: () => T): T {
  const orig = process.argv[1];
  process.argv[1] = value;
  try {
    return body();
  } finally {
    process.argv[1] = orig;
  }
}

describe('resolveGbrainCliPath', () => {
  test('accepts a compiled binary that exists on disk', () => {
    withArgv1(realBinary, () => {
      expect(resolveGbrainCliPath()).toBe(realBinary);
    });
  });

  test('accepts a source entry that exists on disk', () => {
    withArgv1(realSource, () => {
      expect(resolveGbrainCliPath()).toBe(realSource);
    });
  });

  test('REGRESSION: rejects the bunfs virtual path from a compiled build', () => {
    // The exact argv[1] a `bun build --compile` binary sees. It ends in
    // /gbrain, so every name-based check accepts it — and spawn() cannot
    // execute it, because it does not exist outside the bundle.
    withArgv1('/$bunfs/root/gbrain', () => {
      let resolved: string | null = null;
      try {
        resolved = resolveGbrainCliPath();
      } catch {
        // No gbrain on $PATH in this environment: throwing is the correct
        // outcome. The daemon then degrades to inline instead of ENOENT-looping.
        return;
      }
      expect(resolved).not.toBe('/$bunfs/root/gbrain');
      expect(resolved).not.toContain('$bunfs');
    });
  });

  test('a resolved path always exists on the real filesystem', () => {
    withArgv1('/$bunfs/root/gbrain', () => {
      let resolved: string | null = null;
      try {
        resolved = resolveGbrainCliPath();
      } catch {
        return;
      }
      expect(existsSync(resolved!)).toBe(true);
    });
  });
});
