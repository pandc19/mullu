import type { Database } from '@mullu/db';
import type { Book } from '@mullu/schemas';
import { createApp } from './app.ts';
import { createAuth } from './auth.ts';
import { createPerson } from './people.ts';

export { readMonth } from './book.ts';

const appUrl = 'http://localhost:3000';
export const testPassword = 'a long test password';

/** The real API with a test database, called without a network. */
export function testApi(db: Database) {
  const logs: string[] = [];
  const auth = createAuth({ db, secret: 'only-for-tests-'.repeat(3), appUrl });
  const app = createApp({ db, auth, appUrl, log: (message) => logs.push(message) });
  let visitor = 0;

  const send = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.request(path, {
      method,
      headers: { origin: appUrl, 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  /** Each visitor has an address of its own, because sign-in attempts are limited by address. */
  const signIn = (email: string, password: string, from = `10.0.0.${++visitor}`) =>
    send('POST', '/api/auth/sign-in/email', { email, password }, { 'cf-connecting-ip': from });

  return {
    logs,
    send,
    signIn,
    /** Creates a person with a new budget and signs in. */
    async person(name: string) {
      const email = `${name.toLowerCase()}@example.com`;
      await createPerson(db, auth, {
        name,
        email,
        password: testPassword,
        workspace: {
          name,
          currency: 'USD',
          timeZone: 'America/Guayaquil',
          language: 'en',
        },
      });
      const response = await signIn(email, testPassword);
      const cookie = response.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ');
      const call = (method: string, path: string, body?: unknown) =>
        send(method, `/api${path}`, body, { cookie });
      return {
        call,
        /** For requests that must work. */
        book: async (method = 'GET', path = '/book', body?: unknown): Promise<Book> => {
          const result = await call(method, path, body);
          if (!result.ok) throw new Error(`${method} ${path}: ${await result.text()}`);
          return (await result.json()) as Book;
        },
        /** For requests that must fail. */
        code: async (method: string, path: string, body?: unknown): Promise<string> => {
          const result = await call(method, path, body);
          if (result.ok) throw new Error(`${method} ${path} should have failed`);
          return ((await result.json()) as { code: string }).code;
        },
      };
    },
  };
}
