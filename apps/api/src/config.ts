import { z } from 'zod';

const env = z.object({
  DATABASE_URL: z.url(),
  /** The public address. Sign-in and the origin check depend on it. */
  APP_URL: z.url().transform((url) => new URL(url).origin),
  BETTER_AUTH_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().default(3000),
  /** Folder with the exported web app. */
  WEB_DIR: z.string().optional(),
  MIGRATIONS_DIR: z.string().optional(),
});
export type Config = z.infer<typeof env>;

export function readConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const result = env.safeParse(source);
  if (result.success) return result.data;
  // Names only: the values may be secrets.
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
  throw new Error(`Missing or wrong environment variables: ${names.join(', ')}`);
}
