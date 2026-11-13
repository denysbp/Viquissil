import vinext from 'vinext';
import { defineConfig } from 'vite';
import hostingConfig from './.openai/hosting.json';
import { readExecutionProfile } from './scripts/execution-profile.mjs';
import { configureToolEnvironment } from './scripts/tool-environment.mjs';
import { sites } from './scripts/vite/sites-vite-plugin';
import { connectorPreview } from './scripts/vite/connector-preview-plugin.mjs';

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID = '00000000-0000-4000-8000-000000000000';

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === 'seatbelt';
const managedLinux = readExecutionProfile() === 'managed-linux';

const localBindingConfig = {
  ...(process.env.CF_WORKER_NAME ? { name: process.env.CF_WORKER_NAME } : {}),
  main: './worker/index.ts',
  compatibility_flags: ['nodejs_compat'],
  // Do not wipe variables configured in the Cloudflare dashboard on deploy.
  keep_vars: true,
  d1_databases: d1
    ? [
        {
          binding: d1,
          // Production deploys set these to the real D1 database (see DEPLOY-CLOUDFLARE.md).
          database_name: process.env.CF_D1_DATABASE_NAME || 'site-creator-d1',
          database_id: process.env.CF_D1_DATABASE_ID || SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
          migrations_dir: 'drizzle',
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: process.env.CF_R2_BUCKET_NAME || 'site-creator-r2',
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
