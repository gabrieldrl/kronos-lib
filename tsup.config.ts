import { defineConfig } from 'tsup';
import { config } from 'dotenv';

// Load .env file at BUILD TIME (not runtime)
// These are YOUR backend service URLs - users cannot configure them at runtime
config();

// Get URLs from .env file or environment variables at BUILD TIME
const workerUrl = process.env.KRONOS_WORKER_URL || 'https://api.kronos.ai';
const mastraUrl = process.env.KRONOS_MASTRA_URL || 'https://mastra.kronos.ai';

console.log('[kronos-lib build] Using service URLs:', {
  workerUrl,
  mastraUrl,
});

export default defineConfig({
  entry: ['src/index.ts', 'src/react/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  minify: false,
  target: 'es2020',
  // Replace process.env references at build time
  esbuildOptions(options) {
    options.define = {
      ...options.define,
      // Replace process.env.KRONOS_WORKER_URL and process.env.KRONOS_MASTRA_URL with actual values
      'process.env.KRONOS_WORKER_URL': JSON.stringify(workerUrl),
      'process.env.KRONOS_MASTRA_URL': JSON.stringify(mastraUrl),
    };
  },
});
