export const port = Number(process.env.E2E_PORT ?? 3210);
export const appUrl = `http://localhost:${port}`;
export const databaseUrl =
  process.env.E2E_DATABASE_URL ??
  'postgresql://mullu_app:mullu_dev_password@localhost:5432/mullu-e2e';
export const secret = 'only-for-e2e-tests-only-for-e2e-tests';
