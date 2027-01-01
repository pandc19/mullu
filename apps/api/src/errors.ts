import type { ErrorCode } from '@mullu/schemas';

const status = {
  'signed-out': 401,
  'no-workspace': 403,
  'not-found': 404,
  invalid: 400,
  'name-taken': 409,
  'account-in-use': 409,
  'future-date': 400,
  'currency-mismatch': 400,
  'is-recurring': 409,
  'in-installments': 409,
  'category-depth': 409,
  'already-used': 409,
  'already-recorded': 409,
  'date-too-early': 400,
  'undo-late': 409,
  unexpected: 500,
} as const satisfies Record<ErrorCode, number>;

/** An error the app can explain. It carries a code, never a sentence. */
export class AppError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
  get status() {
    return status[this.code];
  }
}
