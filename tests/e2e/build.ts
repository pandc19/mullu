import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export default () => {
  execFileSync(fileURLToPath(new URL('../../scripts/build-prototype.sh', import.meta.url)));
};
