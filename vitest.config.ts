import { defineConfig } from 'vitest/config';

// Unit tests: next to the code, no database, no network.
export default defineConfig({ test: { include: ['{packages,apps}/*/src/**/*.test.ts'] } });
