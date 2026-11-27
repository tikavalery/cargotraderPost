import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load local env files without overriding vars already set by the host (Railway/Vercel/etc).
const candidates = [
  path.resolve(__dirname, '../../.env'), // monorepo root
  path.resolve(__dirname, '../.env') // server/.env
];

for (const envPath of candidates) {
  dotenv.config({ path: envPath });
}

/** True when Railway left a variable reference uninterpolated. */
function isUnresolvedReference(value) {
  return /\$\{\{[^}]+\}\}/.test(String(value || ''));
}

function firstUsable(keys) {
  for (const key of keys) {
    const value = process.env[key]?.trim();
    if (!value || isUnresolvedReference(value)) continue;
    return { key, value };
  }
  return null;
}

/**
 * Railway injects DATABASE_URL only when this service references the Postgres plugin.
 * Some projects expose the private URL, the public URL, or the PG* parts instead.
 */
function resolveDatabaseUrl() {
  const rawDatabaseUrl = process.env.DATABASE_URL?.trim() || '';
  if (rawDatabaseUrl && isUnresolvedReference(rawDatabaseUrl)) {
    console.error(
      '[railway] DATABASE_URL is an unresolved reference (it still contains ${{ ... }}). Re-add it on this service: Variables → Add Reference → Postgres → DATABASE_URL.'
    );
    delete process.env.DATABASE_URL;
  }

  const direct = firstUsable([
    'DATABASE_URL',
    'DATABASE_PRIVATE_URL',
    'DATABASE_PUBLIC_URL',
    'POSTGRES_URL',
    'POSTGRES_PRISMA_URL'
  ]);
  if (direct) {
    if (direct.key !== 'DATABASE_URL') {
      process.env.DATABASE_URL = direct.value;
      console.log(`[railway] DATABASE_URL was unset; using ${direct.key}`);
    }
    return;
  }

  const host = process.env.PGHOST?.trim() || process.env.POSTGRES_HOST?.trim();
  const user = process.env.PGUSER?.trim() || process.env.POSTGRES_USER?.trim();
  const password = process.env.PGPASSWORD ?? process.env.POSTGRES_PASSWORD;
  const database = process.env.PGDATABASE?.trim() || process.env.POSTGRES_DB?.trim();
  const port = process.env.PGPORT?.trim() || process.env.POSTGRES_PORT?.trim() || '5432';
  if (!host || !user || password == null || String(password).length === 0 || !database) return;
  if ([host, user, String(password), database].some(isUnresolvedReference)) return;

  process.env.DATABASE_URL = `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(String(password))}@${host}:${port}/${database}`;
  console.log('[railway] DATABASE_URL was unset; built it from PGHOST, PGUSER, PGPASSWORD, and PGDATABASE');
}

/** Public Railway proxy URLs need SSL. Private *.railway.internal URLs must stay as issued. */
function normalizeDatabaseUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return raw;
  if (!/railway\.app|rlwy\.net/i.test(raw)) return raw;
  if (/([?&])sslmode=/i.test(raw)) return raw;
  return `${raw}${raw.includes('?') ? '&' : '?'}sslmode=require`;
}

resolveDatabaseUrl();

if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = normalizeDatabaseUrl(process.env.DATABASE_URL);
}

if (process.env.NODE_ENV === 'production' && /127\.0\.0\.1|localhost/i.test(process.env.DATABASE_URL || '')) {
  console.error(
    '[production] DATABASE_URL points to localhost. On Railway → web → Variables: delete DATABASE_URL, then Add Variable → Reference → Postgres → DATABASE_URL.'
  );
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.warn(
    `Warning: DATABASE_URL not found. Expected it from the host environment or .env at: ${candidates.join(' or ')}`
  );
}
