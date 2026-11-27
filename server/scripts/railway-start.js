/**
 * Ensure schema exists on Railway, then start the API.
 * Tries migrate deploy first; falls back to db push if needed.
 */
import '../src/config/env.js';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DB_ENV_KEYS = [
  'DATABASE_URL',
  'DATABASE_PRIVATE_URL',
  'DATABASE_PUBLIC_URL',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'PGHOST',
  'PGPORT',
  'PGUSER',
  'PGPASSWORD',
  'PGDATABASE',
  'POSTGRES_HOST',
  'POSTGRES_PORT',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'POSTGRES_DB'
];

function run(cmd, args) {
  console.log(`[railway] $ ${path.basename(cmd)} ${args.join(' ')}`);
  return spawnSync(cmd, args, {
    cwd: root,
    env: process.env,
    stdio: 'inherit'
  });
}

function runPrisma(args) {
  const cli = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
  if (fs.existsSync(cli)) {
    return run(process.execPath, [cli, ...args]);
  }
  console.warn('[railway] Local prisma CLI missing; falling back to npx');
  return run('npx', ['--yes', 'prisma', ...args]);
}

function databaseTarget() {
  try {
    const url = new URL(process.env.DATABASE_URL);
    const dbName = url.pathname.replace(/^\//, '') || '(none)';
    return `${url.hostname}:${url.port || '5432'}/${dbName}`;
  } catch {
    return '';
  }
}

if (!process.env.DATABASE_URL?.trim()) {
  const present = DB_ENV_KEYS.filter((key) => process.env[key]?.trim());
  console.error('[railway] DATABASE_URL is missing, so Postgres cannot be reached.');
  console.error(
    present.length
      ? `[railway] Related variables present on this service: ${present.join(', ')}`
      : '[railway] This service has none of DATABASE_URL, DATABASE_PRIVATE_URL, DATABASE_PUBLIC_URL, or PGHOST/PGUSER/PGPASSWORD/PGDATABASE.'
  );
  console.error(
    '[railway] Fix in Railway: open this service → Variables → New Variable → Add Reference → your Postgres service → DATABASE_URL. Redeploy. Do not paste a localhost URL.'
  );
  process.exit(1);
}

const target = databaseTarget();
if (!target) {
  console.error('[railway] DATABASE_URL is set but is not a valid URL.');
  process.exit(1);
}
console.log(`[railway] Postgres target ${target}`);

let result = runPrisma(['migrate', 'deploy']);
if (result.status !== 0) {
  console.warn('[railway] migrate deploy failed — trying prisma db push…');
  result = runPrisma(['db', 'push', '--skip-generate', '--accept-data-loss']);
  if (result.status !== 0) {
    console.error('[railway] Could not apply database schema');
    process.exit(result.status || 1);
  }
}

console.log('[railway] Starting API…');
result = run(process.execPath, ['src/index.js']);
process.exit(result.status ?? 1);
