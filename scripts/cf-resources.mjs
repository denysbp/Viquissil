// Single source of truth for the Cloudflare resources (Worker name, D1, R2) used by the build,
// local development and remote migrations. Environment variables (e.g. Cloudflare build
// variables) override the values in wrangler.local.jsonc. None of these values are secrets.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PLACEHOLDER = '00000000-0000-4000-8000-000000000000';

function readLocalConfig() {
  try {
    const raw = readFileSync(
      fileURLToPath(new URL('../wrangler.local.jsonc', import.meta.url)),
      'utf8',
    );
    // JSONC: drop // and /* */ comments outside strings is unnecessary here; the file is plain JSON
    // plus optional full-line comments.
    return JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''));
  } catch {
    return {};
  }
}

export function cloudflareResources(env = process.env) {
  const local = readLocalConfig();
  const d1 = local.d1_databases?.[0] || {};
  const r2 = local.r2_buckets?.[0] || {};
  return {
    workerName: env.CF_WORKER_NAME || 'viquissil',
    d1Name: env.CF_D1_DATABASE_NAME || d1.database_name || 'site-creator-d1',
    d1Id: env.CF_D1_DATABASE_ID || d1.database_id || PLACEHOLDER,
    r2Bucket: env.CF_R2_BUCKET_NAME || r2.bucket_name || 'site-creator-r2',
    placeholder(id) {
      return id === PLACEHOLDER;
    },
  };
}
