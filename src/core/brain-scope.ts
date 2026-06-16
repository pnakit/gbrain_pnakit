/**
 * Per-token brain scoping.
 *
 * gbrain can front multiple brains (a Knowledge brain and a separate PII vault,
 * each its own Postgres DB + MCP process). A bearer token can be BOUND to a
 * specific brain so a Knowledge-brain token cannot be used to read the vault.
 *
 * The binding rides the existing `access_tokens.scopes TEXT[]` column as a
 * `brain:<name>` tag (no schema migration needed). The serving layer (the HTTP
 * MCP front-end that verifies bearer tokens) calls `tokenScopesAllowBrain` with
 * the token's scopes and the brain it is about to serve, and rejects a mismatch.
 *
 * Back-compat: a token with NO `brain:` scope is unrestricted (works against any
 * brain), so existing single-brain tokens keep working. A `brain:*` tag is an
 * explicit wildcard. This module is pure (no DB, no IO) so it is trivially
 * testable and safe to import anywhere.
 */

export const BRAIN_SCOPE_PREFIX = 'brain:';

/** The scope tag that binds a token to brain `name`. */
export function brainScopeTag(name: string): string {
  return `${BRAIN_SCOPE_PREFIX}${name}`;
}

/** Extract the brain names a token's scopes restrict it to (without the prefix). */
export function brainScopesOf(scopes: readonly string[] | null | undefined): string[] {
  if (!scopes) return [];
  return scopes
    .filter((s) => typeof s === 'string' && s.startsWith(BRAIN_SCOPE_PREFIX))
    .map((s) => s.slice(BRAIN_SCOPE_PREFIX.length));
}

/**
 * Decide whether a token may operate on `brain`.
 * - No `brain:` scopes at all  -> allowed (unrestricted, back-compat).
 * - `brain:*` present          -> allowed (explicit wildcard).
 * - `brain:<brain>` present    -> allowed.
 * - has brain scopes but none match -> denied.
 */
export function tokenScopesAllowBrain(
  scopes: readonly string[] | null | undefined,
  brain: string,
): boolean {
  const restrictions = brainScopesOf(scopes);
  if (restrictions.length === 0) return true; // unrestricted
  if (restrictions.includes('*')) return true;
  return restrictions.includes(brain);
}
