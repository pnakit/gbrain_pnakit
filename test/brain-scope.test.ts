/**
 * Per-token brain scoping logic (pure, no DB).
 */
import { describe, test, expect } from 'bun:test';
import { brainScopeTag, brainScopesOf, tokenScopesAllowBrain } from '../src/core/brain-scope.ts';

describe('brain-scope: brainScopeTag', () => {
  test('prefixes the brain name', () => {
    expect(brainScopeTag('enereg-knowledge')).toBe('brain:enereg-knowledge');
  });
});

describe('brain-scope: brainScopesOf', () => {
  test('extracts only brain: scopes, stripping the prefix', () => {
    expect(brainScopesOf(['brain:knowledge', 'read', 'brain:pii'])).toEqual(['knowledge', 'pii']);
  });
  test('null/empty -> []', () => {
    expect(brainScopesOf(null)).toEqual([]);
    expect(brainScopesOf(undefined)).toEqual([]);
    expect(brainScopesOf([])).toEqual([]);
  });
});

describe('brain-scope: tokenScopesAllowBrain', () => {
  test('no brain scopes -> unrestricted (back-compat)', () => {
    expect(tokenScopesAllowBrain(null, 'pii')).toBe(true);
    expect(tokenScopesAllowBrain([], 'pii')).toBe(true);
    expect(tokenScopesAllowBrain(['read', 'write'], 'pii')).toBe(true);
  });

  test('matching brain scope -> allowed', () => {
    expect(tokenScopesAllowBrain(['brain:knowledge'], 'knowledge')).toBe(true);
  });

  test('non-matching brain scope -> denied (the vault protection)', () => {
    // A Knowledge-brain token must NOT open the PII vault.
    expect(tokenScopesAllowBrain(['brain:knowledge'], 'pii')).toBe(false);
  });

  test('wildcard brain:* -> allowed for any brain', () => {
    expect(tokenScopesAllowBrain(['brain:*'], 'pii')).toBe(true);
    expect(tokenScopesAllowBrain(['brain:*'], 'knowledge')).toBe(true);
  });

  test('multiple brain scopes -> allowed if any matches', () => {
    expect(tokenScopesAllowBrain(['brain:knowledge', 'brain:pii'], 'pii')).toBe(true);
    expect(tokenScopesAllowBrain(['brain:knowledge', 'brain:other'], 'pii')).toBe(false);
  });
});
