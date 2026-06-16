/**
 * --brain / profile selector resolution (config.ts).
 *
 * Verifies GBRAIN_PROFILE selects ~/.gbrain/profiles/<name>.json, that traversal
 * names are rejected, and that no profile preserves the default config path.
 */
import { describe, test, expect, afterEach } from 'bun:test';
import { activeProfile, validateProfileName, activeConfigPath } from '../src/core/config.ts';

const savedProfile = process.env.GBRAIN_PROFILE;

afterEach(() => {
  // Restore env so tests don't leak state into each other.
  if (savedProfile === undefined) delete process.env.GBRAIN_PROFILE; else process.env.GBRAIN_PROFILE = savedProfile;
});

describe('config profile: validateProfileName', () => {
  test('accepts normal names', () => {
    expect(() => validateProfileName('enereg-knowledge')).not.toThrow();
    expect(() => validateProfileName('enereg_pii')).not.toThrow();
    expect(() => validateProfileName('brain1')).not.toThrow();
  });
  test('rejects path traversal and slashes', () => {
    expect(() => validateProfileName('../etc/passwd')).toThrow();
    expect(() => validateProfileName('a/b')).toThrow();
    expect(() => validateProfileName('.hidden')).toThrow();
    expect(() => validateProfileName('')).toThrow();
  });
});

describe('config profile: activeProfile', () => {
  test('null when GBRAIN_PROFILE unset', () => {
    delete process.env.GBRAIN_PROFILE;
    expect(activeProfile()).toBeNull();
  });
  test('returns the validated profile name', () => {
    process.env.GBRAIN_PROFILE = 'enereg-pii';
    expect(activeProfile()).toBe('enereg-pii');
  });
  test('throws on a traversal profile name', () => {
    process.env.GBRAIN_PROFILE = '../../evil';
    expect(() => activeProfile()).toThrow();
  });
});

describe('config profile: activeConfigPath selection', () => {
  test('no profile -> default config.json', () => {
    delete process.env.GBRAIN_PROFILE;
    expect(activeConfigPath().endsWith('/.gbrain/config.json')).toBe(true);
  });

  test('GBRAIN_PROFILE -> profiles/<name>.json (the per-brain config file)', () => {
    process.env.GBRAIN_PROFILE = 'enereg-pii';
    expect(activeConfigPath().endsWith('/.gbrain/profiles/enereg-pii.json')).toBe(true);
    process.env.GBRAIN_PROFILE = 'enereg-knowledge';
    expect(activeConfigPath().endsWith('/.gbrain/profiles/enereg-knowledge.json')).toBe(true);
  });

  test('a traversal profile name throws rather than resolving outside ~/.gbrain', () => {
    process.env.GBRAIN_PROFILE = '../../evil';
    expect(() => activeConfigPath()).toThrow();
  });
});
