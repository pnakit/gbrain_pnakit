import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type { EngineConfig } from './types.ts';

// Lazy-evaluated to avoid calling homedir() at module scope (breaks in serverless/bundled environments)
function getConfigDir() { return join(homedir(), '.gbrain'); }
function getConfigPath() { return join(getConfigDir(), 'config.json'); }

/**
 * Profile (a.k.a. "brain") selector. One gbrain binary can front multiple brains
 * — e.g. a Knowledge brain and a separate PII vault, each its own Postgres DB.
 * The active profile is chosen by `--brain <name>` (CLI) which sets GBRAIN_PROFILE,
 * or by setting GBRAIN_PROFILE directly. No profile => the default config.json,
 * preserving existing single-brain behavior exactly.
 *
 * A profile's config lives at ~/.gbrain/profiles/<name>.json (same shape as
 * config.json). Profile names are validated to prevent path traversal.
 */
export function activeProfile(): string | null {
  const p = process.env.GBRAIN_PROFILE;
  if (!p) return null;
  validateProfileName(p);
  return p;
}

export function validateProfileName(name: string): void {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) {
    throw new Error(
      `Invalid brain/profile name: "${name}" (allowed: alphanumeric, hyphen, underscore; must start alphanumeric)`,
    );
  }
}

function getProfilePath(name: string): string {
  validateProfileName(name);
  return join(getConfigDir(), 'profiles', `${name}.json`);
}

/** Resolve the config file path for the active profile (or the default). */
export function activeConfigPath(): string {
  const profile = activeProfile();
  return profile ? getProfilePath(profile) : getConfigPath();
}

export interface GBrainConfig {
  engine: 'postgres' | 'pglite';
  database_url?: string;
  database_path?: string;
  openai_api_key?: string;
  anthropic_api_key?: string;
}

/**
 * Load config with credential precedence: env vars > config file.
 * Plugin config is handled by the plugin runtime injecting env vars.
 */
export function loadConfig(): GBrainConfig | null {
  let fileConfig: GBrainConfig | null = null;
  try {
    // Reads the active profile's config when GBRAIN_PROFILE is set, else config.json.
    const raw = readFileSync(activeConfigPath(), 'utf-8');
    fileConfig = JSON.parse(raw) as GBrainConfig;
  } catch { /* no config file */ }

  // Try env vars
  const dbUrl = process.env.GBRAIN_DATABASE_URL || process.env.DATABASE_URL;

  if (!fileConfig && !dbUrl) return null;

  // Infer engine type if not explicitly set
  const inferredEngine: 'postgres' | 'pglite' = fileConfig?.engine
    || (fileConfig?.database_path ? 'pglite' : 'postgres');

  // Merge: env vars override config file
  const merged = {
    ...fileConfig,
    engine: inferredEngine,
    ...(dbUrl ? { database_url: dbUrl } : {}),
    ...(process.env.OPENAI_API_KEY ? { openai_api_key: process.env.OPENAI_API_KEY } : {}),
  };
  return merged as GBrainConfig;
}

export function saveConfig(config: GBrainConfig): void {
  mkdirSync(getConfigDir(), { recursive: true });
  writeFileSync(getConfigPath(), JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  try {
    chmodSync(getConfigPath(), 0o600);
  } catch {
    // chmod may fail on some platforms
  }
}

export function toEngineConfig(config: GBrainConfig): EngineConfig {
  return {
    engine: config.engine,
    database_url: config.database_url,
    database_path: config.database_path,
  };
}

export function configDir(): string {
  return join(homedir(), '.gbrain');
}

export function configPath(): string {
  return join(configDir(), 'config.json');
}
