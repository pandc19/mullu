/* Writes into the built sw.js which files it has to keep. Runs after every build. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
const files = readdirSync(dist, { recursive: true })
  .map((file) => `/${file.replaceAll('\\', '/')}`)
  .filter((file) => file === '/index.html' || /^\/(_expo|assets)\/.*\.(js|css|ttf)$/.test(file))
  .sort();
const hash = createHash('sha256');
for (const file of files) hash.update(file).update(readFileSync(new URL(`.${file}`, dist)));

const worker = new URL('sw.js', dist);
const before = readFileSync(worker, 'utf8');
const after = before
  .replace("const VERSION = '';", `const VERSION = '${hash.digest('hex').slice(0, 16)}';`)
  .replace('const FILES = [];', `const FILES = ${JSON.stringify(files)};`);
if (!files.some((file) => file.endsWith('.js')) || after.split(files[0]).length < 2)
  throw new Error('The app was not built as expected: nothing to keep for offline use');
writeFileSync(worker, after);
