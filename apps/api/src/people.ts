import type { Database } from '@mullu/db';
import { MIN_PASSWORD_LENGTH } from './auth.ts';
import type { Auth } from './auth.ts';
import type { NewWorkspace } from './starter.ts';
import { createWorkspace, joinWorkspace } from './starter.ts';

export interface NewPerson {
  email: string;
  name: string;
  password: string;
  /** An existing workspace to join, or the details of a new one. */
  workspace: string | NewWorkspace;
}

/** Creates a person who can sign in. There is no public registration. */
export async function createPerson(db: Database, auth: Auth, input: NewPerson) {
  const email = input.email.trim().toLowerCase();
  if (!/^\S+@\S+$/.test(email)) throw new Error('That is not an email address');
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`The password needs at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  const { internalAdapter, password } = await auth.$context;
  if (await internalAdapter.findUserByEmail(email)) throw new Error('That email already exists');
  const user = await internalAdapter.createUser(
    { email, name: input.name, emailVerified: true },
    { method: 'email-password' },
  );
  try {
    await internalAdapter.linkAccount({
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: await password.hash(input.password),
    });
    if (typeof input.workspace === 'string') await joinWorkspace(db, user.id, input.workspace);
    else await createWorkspace(db, user.id, input.workspace);
  } catch (error) {
    await internalAdapter.deleteUser(user.id);
    throw error;
  }
  return user.id;
}
