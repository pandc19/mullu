import type { Book, ErrorCode } from '@mullu/schemas';
import { errorCodes } from '@mullu/schemas';

export class ApiError extends Error {
  readonly code: ErrorCode | 'offline';
  constructor(code: ErrorCode | 'offline') {
    super(code);
    this.code = code;
  }
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError('offline');
  }
}

/** Every change answers with the whole book, already added up by the server. */
export async function call<T = Book>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await send(method, `/api${path}`, body);
  const data: unknown = await response.json().catch(() => undefined);
  if (response.ok && data) return data as T;
  const code = (data as { code?: string } | undefined)?.code;
  throw new ApiError(errorCodes.find((known) => known === code) ?? 'unexpected');
}

export async function signIn(email: string, password: string): Promise<'ok' | 'wrong' | 'tooMany'> {
  const response = await send('POST', '/api/auth/sign-in/email', { email, password });
  if (response.ok) return 'ok';
  if (response.status === 429) return 'tooMany';
  if (response.status >= 500) throw new ApiError('unexpected');
  return 'wrong';
}

export async function signOut(): Promise<void> {
  const response = await send('POST', '/api/auth/sign-out', {});
  if (!response.ok) throw new ApiError('unexpected');
}
