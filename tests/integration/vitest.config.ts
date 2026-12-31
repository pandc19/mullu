import { defineConfig } from 'vitest/config';

// Every file rebuilds mullu-test, so files run one at a time.
export default defineConfig({ test: { include: ['*.test.ts'], fileParallelism: false } });
