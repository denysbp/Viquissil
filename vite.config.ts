import vinext from 'vinext';
import { defineConfig } from 'vite';
import hostingConfig from './.openai/hosting.json';
import { readExecutionProfile } from './scripts/execution-profile.mjs';
import { configureToolEnvironment } from './scripts/tool-environment.mjs';
import { sites } from './scripts/vite/sites-vite-plugin';
import { connectorPreview } from './scripts/vite/connector-preview-plugin.mjs';
import { cloudflareResources } from './scripts/cf-resources.mjs';

const { d1, r2 } = hostingConfig;
// Worker name, D1 database and R2 bucket: wrangler.local.jsonc, overridable by CF_* variables.
const resources = cloudflareResources();

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === 'seatbelt';
const managedLinux = readExecutionProfile() === 'managed-linux';

const localBindingConfig = {
  name: resources.workerName,
  main: './worker/index.ts',
  compatibility_flags: ['nodejs_compat'],
  // Do not wipe variables configured in the Cloudflare dashboard on deploy.
  keep_vars: true,
  // Every 5 minutes: retries of queued WhatsApp payment confirmations (lib/whatsapp.mjs).
  triggers: { crons: ['*/5 * * * *'] },
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: resources.d1Name,
          database_id: resources.d1Id,
          migrations_dir: 'drizzle',
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: resources.r2Bucket,
        },
      ]
    : [],
};

export default defineConfig(async ({ command }) => {
  configureToolEnvironment(process.cwd());

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import('@cloudflare/vite-plugin');

  return {
    server: {
      ...(managedLinux ? { host: '0.0.0.0', allowedHosts: ['terminal.local'] } : {}),
      ...(isCodexSeatbeltSandbox ? { watch: { useFsEvents: false, usePolling: true } } : {}),
    },
    plugins: [
      vinext(),
      // The ChatGPT Sites sign-in emulator is only used when AUTH_MODE=sites.
      sites({ mockAuth: !managedLinux && process.env.AUTH_MODE === 'sites' }),
      connectorPreview(),
      cloudflare({
        viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
        inspectorPort: false,
        config: {
          ...localBindingConfig,
          ...(command === 'serve'
            ? {
                services: [
                  {
                    binding: 'CONNECTORS',
                    service: 'sites-connector-preview',
                    entrypoint: 'ConnectorPreview',
                  },
                ],
              }
            : {}),
        },
        ...(command === 'serve'
          ? {
              auxiliaryWorkers: [
                {
                  config: {
                    name: 'sites-connector-preview',
                    main: './scripts/connector-preview/worker.mjs',
                    compatibility_date: '2026-05-15',
                  },
                },
              ],
            }
          : {}),
      }),
    ],
  };
});
