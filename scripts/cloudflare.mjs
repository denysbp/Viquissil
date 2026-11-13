// Cloudflare production helper (Workers + D1 + R2). Reads non-secret resource names from
// .env.cloudflare (see .env.cloudflare.example). Secrets are entered interactively with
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
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
try {
  loadEnvFile('.env.cloudflare');
} catch (e) {
  if (e.code === 'ENOENT') throw Error('Crie .env.cloudflare a partir de .env.cloudflare.example.');
  throw e;
}
const need = ['CF_WORKER_NAME', 'CF_D1_DATABASE_NAME', 'CF_D1_DATABASE_ID', 'CF_R2_BUCKET_NAME'];
for (const k of need) if (!process.env[k]) throw Error(`Falta ${k} em .env.cloudflare.`);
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
      name: process.env.CF_WORKER_NAME,
      main: resolve('worker/index.ts'),
      compatibility_date: '2026-05-15',
      compatibility_flags: ['nodejs_compat'],
      d1_databases: [
        {
          binding: 'DB',
          database_name: process.env.CF_D1_DATABASE_NAME,
          database_id: process.env.CF_D1_DATABASE_ID,
          migrations_dir: resolve('drizzle'),
        },
      ],
      r2_buckets: [{ binding: 'BUCKET', bucket_name: process.env.CF_R2_BUCKET_NAME }],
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
    process.env.CF_D1_DATABASE_NAME,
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
} else if (action === 'tail') wrangler(['tail', process.env.CF_WORKER_NAME]);
else throw Error('Utilização: node scripts/cloudflare.mjs migrate|deploy|secret NOME|tail');
