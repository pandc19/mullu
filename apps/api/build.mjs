// Packs the API into two files, so the image needs no node_modules.
import { build } from 'esbuild';

await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: ['src/server.ts', 'src/create-owner.ts'],
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  minifySyntax: true,
  sourcemap: 'linked',
  external: ['pg-native', 'cloudflare:sockets'],
  // Some dependencies still call require(), which ES modules lack.
  banner: {
    js: "import { createRequire as mulluRequire } from 'node:module'; const require = mulluRequire(import.meta.url);",
  },
  logLevel: 'info',
});
