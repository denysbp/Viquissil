// Cloudflare production helper (Workers + D1 + R2). Resource names/IDs come from
// wrangler.local.jsonc, optionally overridden by CF_* variables or .env.cloudflare. Secrets are entered interactively with
// `wrangler secret put` and are never written to disk by this script.
//   node scripts/cloudflare.mjs migrate        apply D1 migrations to the remote database
//   node scripts/cloudflare.mjs deploy         build and deploy the Worker
//   node scripts/cloudflare.mjs secret NAME    set a Worker secret (prompted by wrangler)
//   node scripts/cloudflare.mjs tail           stream production logs
import { loadEnvFile } from 'node:process';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { cloudflareResources } from './cf-resources.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
try {
  loadEnvFile('.env.cloudflare'); // optional; CF_* variables or wrangler.local.jsonc also work
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const res = cloudflareResources();
if (res.placeholder(res.d1Id))
  throw Error(
    'Defina o ID real da base D1 em wrangler.local.jsonc (database_id) ou na variável CF_D1_DATABASE_ID.',
  );
const wrangler = (args) => {
  const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], {
    stdio: 'inherit',
    env: process.env,
  });
  if (r.status) process.exit(r.status);
};
const config = '.wrangler/production.json';
mkdirSync('.wrangler', { recursive: true });
writeFileSync(
  config,
  JSON.stringify(
    {
      name: res.workerName,
      main: resolve('worker/index.ts'),
      compatibility_date: '2026-05-15',
      compatibility_flags: ['nodejs_compat'],
      d1_databases: [
        {
          binding: 'DB',
          database_name: res.d1Name,
          database_id: res.d1Id,
          migrations_dir: resolve('drizzle'),
        },
      ],
      r2_buckets: [{ binding: 'BUCKET', bucket_name: res.r2Bucket }],
    },
    null,
    2,
  ),
);
const [action, name] = process.argv.slice(2);
if (action === 'migrate')
  wrangler([
    'd1',
    'migrations',
    'apply',
    res.d1Name,
    '--remote',
    '--config',
    config,
  ]);
else if (action === 'deploy') {
  const build = spawnSync(process.execPath, ['scripts/run-framework.mjs', 'build'], {
    stdio: 'inherit',
    env: process.env,
  });
  if (build.status) process.exit(build.status);
  wrangler(['deploy', '--config', 'dist/server/wrangler.json']);
} else if (action === 'secret') {
  if (!/^[A-Z][A-Z0-9_]+$/.test(name || '')) throw Error('Indique o nome do segredo.');
  wrangler(['secret', 'put', name, '--config', config]);
} else if (action === 'tail') wrangler(['tail', res.workerName]);
else throw Error('Utilização: node scripts/cloudflare.mjs migrate|deploy|secret NOME|tail');
