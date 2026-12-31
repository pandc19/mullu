/*
 * Creates someone who can sign in. It asks for everything, and never shows the password.
 *   pnpm owner:create                        with a new, empty budget
 *   pnpm owner:create --workspace <id>       with one the importer already filled
 */
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { connect } from '@mullu/db';
import { createAuth } from './auth.ts';
import { readConfig } from './config.ts';
import { createPerson } from './people.ts';

function ask(question: string, secret = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (secret) {
      const out = rl as unknown as { _writeToOutput: (text: string) => void };
      const write = out._writeToOutput.bind(rl);
      out._writeToOutput = (text) => {
        if (text.startsWith(question)) write(question);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (secret) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

const { values } = parseArgs({ options: { workspace: { type: 'string' } } });
const config = readConfig();
const { db, close } = connect(config.DATABASE_URL);
try {
  console.log(`Database: ${new URL(config.DATABASE_URL).pathname.slice(1)}`);
  const auth = createAuth({ db, secret: config.BETTER_AUTH_SECRET, appUrl: config.APP_URL });
  const name = await ask('Name: ');
  const email = await ask('Email: ');
  const password = await ask('Password (not shown): ', true);
  if ((await ask('Repeat the password: ', true)) !== password) {
    throw new Error('The passwords are not the same');
  }
  await createPerson(db, auth, {
    name,
    email,
    password,
    workspace: values.workspace ?? {
      name,
      currency: 'USD',
      timeZone: 'America/Guayaquil',
      language: 'es',
    },
  });
  console.log(`Done. Sign in at ${config.APP_URL}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await close();
}
