import { loadEnvFile } from 'node:process';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
try {
  loadEnvFile('.env');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
  throw Error('Falta o ficheiro .env na raiz.');
}
const keys = [
  'VQ_OWNER_EMAIL',
  'AUTH_MODE',
  'VQ_OWNER_SETUP_TOKEN',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'STRIPE_SECRET_KEY',
  'STRIPE_PUBLISHABLE_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'APP_URL',
  'STRIPE_API_BASE',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_BUSINESS_ACCOUNT_ID',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_API_VERSION',
  'WHATSAPP_TEMPLATE_NAME',
  'WHATSAPP_TEMPLATE_LANGUAGE',
  'WHATSAPP_API_BASE',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_API_KEY',
  'TWILIO_API_SECRET',
  'TWILIO_FROM',
  'TWILIO_MESSAGING_SERVICE_SID',
];
const vars =
  keys
    .filter((k) => process.env[k])
    .map((k) => k + '=' + JSON.stringify(process.env[k]))
    .join('\n') + '\n';
const action = process.argv[2],
  node = process.execPath;
let args;
if (action === 'db-init')
  args = [
    'node_modules/wrangler/bin/wrangler.js',
    'd1',
    'migrations',
    'apply',
    'DB',
    '--local',
    '--config',
    'wrangler.local.jsonc',
    '--persist-to',
    '.wrangler/state',
  ];
else if (action === 'dev')
  args = [
    'scripts/run-framework.mjs',
    'dev',
    '--host',
    process.env.HOST || '127.0.0.1',
    '--port',
    process.env.PORT || '5173',
  ];
else if (action === 'build') args = ['scripts/run-framework.mjs', 'build'];
else if (action === 'start')
  args = [
    '--import',
    './scripts/sites-env.mjs',
    'node_modules/wrangler/bin/wrangler.js',
    'dev',
    '--config',
    'dist/server/wrangler.json',
    '--local',
    '--persist-to',
    '.wrangler/state',
    '--ip',
    process.env.HOST || '127.0.0.1',
    '--port',
    process.env.PORT || '5173',
    '--inspector-port',
    '0',
  ];
else throw Error('Utilização: node scripts/handoff.mjs db-init|dev|build|start');
// Avisos de configuração visíveis no arranque (sem mostrar valores).
if (['dev', 'start'].includes(action)) {
  const warn = (m) => console.warn('\x1b[33m⚠ ' + m + '\x1b[0m');
  if (!process.env.VQ_OWNER_EMAIL)
    warn('VQ_OWNER_EMAIL está vazio no .env: as contas com sessão recebem erro 503.');
  if (!process.env.VQ_OWNER_SETUP_TOKEN || process.env.VQ_OWNER_SETUP_TOKEN.length < 16)
    warn(
      'VQ_OWNER_SETUP_TOKEN em falta ou curto (mín. 16): não é possível criar a conta da direção.',
    );
  const sk = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!sk)
    warn(
      'STRIPE_SECRET_KEY vazio: pagamentos online desativados (aparece o recibo manual com IBAN).',
    );
  else if (!/^(sk|rk)_\S+$/.test(sk))
    warn('STRIPE_SECRET_KEY não começa por sk_ ou rk_: pagamentos online desativados.');
  else console.log('✓ Stripe ativa (' + (sk.includes('_test_') ? 'modo de testes' : 'LIVE') + ')');
  if (process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_WEBHOOK_SECRET)
    warn(
      'STRIPE_WEBHOOK_SECRET vazio: os pagamentos não serão confirmados (use o whsec_ do stripe listen).',
    );
  if (process.env.STRIPE_SECRET_KEY && !process.env.APP_URL)
    warn('APP_URL vazio: será usado o endereço do pedido nos URLs de regresso da Stripe.');
}
// Adaptar o único .env editável ao formato que o emulador Workers consome.
// Estes ficheiros são locais, gerados e ignorados pelo Git.
writeFileSync('.dev.vars', vars, { mode: 0o600 });
if (action === 'start') {
  mkdirSync('dist/server', { recursive: true });
  writeFileSync('dist/server/.dev.vars', vars, { mode: 0o600 });
}
const result = spawnSync(node, args, { stdio: 'inherit', env: process.env });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
