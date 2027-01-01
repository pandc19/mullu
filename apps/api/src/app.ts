import type { Database, Tx } from '@mullu/db';
import { inWorkspace, workspacesOf } from '@mullu/db';
import type { Book, ErrorCode } from '@mullu/schemas';
import {
  accountChange,
  balanceChange,
  budgetChange,
  cardTerms,
  categoryChange,
  dropShares,
  payShares,
  sharesChange,
  undoPayments,
  newAccount,
  newCategory,
  editPayment,
  goalChange,
  historyQuery,
  justChange,
  newRecord,
  newRule,
  newRuleFromRecord,
  paymentChange,
  recordChange,
  recordPayment,
  newGoal,
  newInstallments,
  planChange,
  newPayer,
  payerChange,
  recordsQuery,
  ruleChange,
  searchQuery,
  skipPayment,
  spendingQuery,
} from '@mullu/schemas/requests';
import { serveStatic } from '@hono/node-server/serve-static';
import { sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { routePath } from 'hono/route';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import type { Auth } from './auth.ts';
import { languageFrom } from '@mullu/i18n';
import { firstMonth, readBook, readHistory, readMonth } from './book.ts';
import { setTerms } from './cards.ts';
import { AppError } from './errors.ts';
import { exportBudget } from './export.ts';
import * as goals from './goals.ts';
import * as plans from './installments.ts';
import * as ledger from './ledger.ts';
import * as owed from './owed.ts';
import * as payers from './payers.ts';
import * as rules from './rules.ts';
import { search } from './search.ts';
import { readSpendingOf, setBudgets } from './spending.ts';

export interface AppOptions {
  db: Database;
  auth: Auth;
  appUrl: string;
  webDir?: string | undefined;
  log?: (message: string) => void;
}

type Env = { Variables: { user: Book['user']; workspaceId: string } };

/** Database rules that people can run into, and how to explain them. */
function known(error: unknown): ErrorCode | undefined {
  for (let e = error; e instanceof Error; e = e.cause) {
    const code = rules.explain(e);
    if (code) return code;
    if ('constraint' in e && e.constraint === 'category_depth') return 'category-depth';
    if ('constraint' in e && e.constraint === 'transaction_payer_month') return 'already-recorded';
  }
  return undefined;
}

export function createApp({ db, auth, appUrl, webDir, log = console.error }: AppOptions) {
  const app = new Hono<Env>();

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        // react-native-web writes its styles into the page.
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        objectSrc: ["'none'"],
      },
    }),
  );

  app.use(compress());

  app.get('/api/health', async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false }, 503);
    }
  });

  app.use('/api/*', bodyLimit({ maxSize: 64 * 1024 }));
  // Cookies travel with requests from any novaej.com page, so changes must come from our own.
  app.use('/api/*', async (c, next) => {
    if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('origin') !== appUrl) {
      return c.json({ code: 'invalid' }, 403);
    }
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

  app.use('/api/*', async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) throw new AppError('signed-out');
    const [workspaceId] = await workspacesOf(db, session.user.id);
    if (!workspaceId) throw new AppError('no-workspace');
    c.set('user', { name: session.user.name, email: session.user.email });
    c.set('workspaceId', workspaceId);
    await next();
  });

  /** Reads and checks the body, or the ID in the address. */
  const body = async <T extends z.ZodType>(c: Context<Env>, schema: T): Promise<z.output<T>> => {
    const result = schema.safeParse(await c.req.json().catch(() => undefined));
    if (!result.success) throw new AppError('invalid');
    return result.data;
  };
  const paramId = (c: Context<Env>) => {
    const result = z.uuid().safeParse(c.req.param('id'));
    if (!result.success) throw new AppError('not-found');
    return result.data;
  };
  /** Every change answers with the whole book, so the app never does the sums. */
  const change = async (c: Context<Env>, work: (tx: Tx, workspaceId: string) => Promise<void>) => {
    const workspaceId = c.get('workspaceId');
    const book = await inWorkspace(db, workspaceId, async (tx) => {
      await work(tx, workspaceId);
      await rules.recordDue(tx, workspaceId);
      await plans.recordInstallments(tx, workspaceId);
      return readBook(tx, c.get('user'));
    });
    return c.json(book);
  };

  app.get('/api/book', (c) => change(c, () => Promise.resolve()));
  app.get('/api/records', async (c) => {
    const query = recordsQuery.safeParse(c.req.query());
    if (!query.success) throw new AppError('invalid');
    return c.json(
      await inWorkspace(db, c.get('workspaceId'), (tx) =>
        readMonth(tx, query.data.month, query.data),
      ),
    );
  });
  app.get('/api/history', async (c) => {
    const query = historyQuery.safeParse(c.req.query());
    if (!query.success) throw new AppError('invalid');
    return c.json(await inWorkspace(db, c.get('workspaceId'), (tx) => readHistory(tx, query.data)));
  });
  app.get('/api/search', async (c) => {
    const query = searchQuery.safeParse(c.req.query());
    if (!query.success) throw new AppError('invalid');
    return c.json(await inWorkspace(db, c.get('workspaceId'), (tx) => search(tx, query.data.text)));
  });
  app.get('/api/spending', async (c) => {
    const query = spendingQuery.safeParse(c.req.query());
    if (!query.success) throw new AppError('invalid');
    const { month, category } = query.data;
    return c.json(
      await inWorkspace(db, c.get('workspaceId'), (tx) =>
        readSpendingOf(tx, month, category, (within) => firstMonth(tx, within)),
      ),
    );
  });
  app.put('/api/budgets', async (c) => {
    const input = await body(c, budgetChange);
    return change(c, (tx, ws) => setBudgets(tx, ws, input.budgets));
  });
  app.get('/api/export', async (c) => {
    const language = languageFrom(c.req.query('language'));
    const { file, name } = await inWorkspace(db, c.get('workspaceId'), (tx) =>
      exportBudget(tx, c.get('user'), language),
    );
    return c.body(new Uint8Array(file), 200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
    });
  });
  app.get('/api/images/:id', async (c) => {
    const id = paramId(c);
    const data = await inWorkspace(db, c.get('workspaceId'), (tx) => ledger.readImage(tx, id));
    // Its ID changes with the picture. Private: only this person's browser may keep it.
    c.header('Cache-Control', 'private, max-age=31536000, immutable');
    return c.body(new Uint8Array(data), 200, { 'Content-Type': 'image/jpeg' });
  });
  app.post('/api/records', async (c) => {
    const input = await body(c, newRecord);
    return change(c, (tx, ws) => ledger.addRecord(tx, ws, input));
  });
  app.patch('/api/records/:id', async (c) => {
    const input = await body(c, recordChange);
    return change(c, (tx, ws) => ledger.changeRecord(tx, ws, paramId(c), input));
  });
  app.post('/api/records/:id/delete', (c) =>
    change(c, (tx) => ledger.setDeleted(tx, paramId(c), true)),
  );
  app.post('/api/records/:id/restore', (c) =>
    change(c, (tx) => ledger.setDeleted(tx, paramId(c), false)),
  );
  app.post('/api/installments', async (c) => {
    const input = await body(c, newInstallments);
    return change(c, (tx, ws) => plans.addPlan(tx, ws, input));
  });
  app.patch('/api/installments/:id', async (c) => {
    const input = await body(c, planChange);
    return change(c, (tx, ws) => plans.changePlan(tx, ws, paramId(c), input));
  });
  app.put('/api/records/:id/shares', async (c) => {
    const input = await body(c, sharesChange);
    return change(c, (tx, ws) => owed.setShares(tx, ws, paramId(c), input.shares));
  });
  app.post('/api/owed/pay', async (c) => {
    const input = await body(c, payShares);
    return change(c, (tx, ws) => owed.pay(tx, ws, input));
  });
  app.post('/api/owed/undo', async (c) => {
    const input = await body(c, undoPayments);
    return change(c, (tx) => owed.undoPay(tx, input));
  });
  app.post('/api/owed/drop', async (c) => {
    const input = await body(c, dropShares);
    return change(c, (tx) => owed.drop(tx, input));
  });
  app.post('/api/records/:id/repeat', async (c) => {
    const input = await body(c, newRuleFromRecord);
    return change(c, (tx, ws) => rules.repeatRecord(tx, ws, paramId(c), input));
  });

  /** The position of a payment in its series. */
  const paramSeq = (c: Context<Env>) => {
    const result = z.coerce.number().int().min(0).max(10_000).safeParse(c.req.param('seq'));
    if (!result.success) throw new AppError('not-found');
    return result.data;
  };
  app.get('/api/rules/:id', async (c) => {
    const id = paramId(c);
    return c.json(await inWorkspace(db, c.get('workspaceId'), (tx) => rules.readRule(tx, id)));
  });
  app.post('/api/rules', async (c) => {
    const input = await body(c, newRule);
    return change(c, (tx, ws) => rules.addRule(tx, ws, input));
  });
  app.patch('/api/rules/:id', async (c) => {
    const input = await body(c, ruleChange);
    return change(c, (tx, ws) => rules.updateRule(tx, ws, paramId(c), input));
  });
  app.post('/api/rules/:id/stop', async (c) => {
    const input = await body(c, justChange);
    return change(c, (tx, ws) => rules.stopRule(tx, ws, paramId(c), input.change));
  });
  app.post('/api/rules/:id/resume', async (c) => {
    const input = await body(c, justChange);
    return change(c, (tx, ws) => rules.resumeRule(tx, ws, paramId(c), input.change));
  });
  app.post('/api/rules/:id/delete', async (c) => {
    const input = await body(c, justChange);
    return change(c, (tx, ws) => rules.deleteRule(tx, ws, paramId(c), input.change));
  });
  app.post('/api/rules/:id/undo', async (c) => {
    const input = await body(c, justChange);
    return change(c, (tx, ws) => rules.undoChange(tx, ws, paramId(c), input.change));
  });
  app.post('/api/rules/:id/payments/:seq/preview', async (c) => {
    const input = await body(c, paymentChange);
    const [id, seq] = [paramId(c), paramSeq(c)];
    return c.json(
      await inWorkspace(db, c.get('workspaceId'), (tx) => rules.previewChange(tx, id, seq, input)),
    );
  });
  app.post('/api/rules/:id/payments/:seq/edit', async (c) => {
    const input = await body(c, editPayment);
    return change(c, (tx, ws) => rules.editPaymentOf(tx, ws, paramId(c), paramSeq(c), input));
  });
  app.post('/api/rules/:id/payments/:seq/record', async (c) => {
    const input = await body(c, recordPayment);
    return change(c, (tx, ws) => rules.recordPaymentOf(tx, ws, paramId(c), paramSeq(c), input));
  });
  app.post('/api/rules/:id/payments/:seq/skip', async (c) => {
    const input = await body(c, skipPayment);
    return change(c, (tx, ws) => rules.skipPaymentOf(tx, ws, paramId(c), paramSeq(c), input));
  });
  app.post('/api/rules/:id/payments/:seq/restore', async (c) => {
    const input = await body(c, justChange);
    return change(c, (tx, ws) =>
      rules.restorePaymentOf(tx, ws, paramId(c), paramSeq(c), input.change),
    );
  });

  app.post('/api/goals', async (c) => {
    const input = await body(c, newGoal);
    return change(c, (tx, ws) => goals.addGoal(tx, ws, input));
  });
  app.patch('/api/goals/:id', async (c) => {
    const input = await body(c, goalChange);
    return change(c, (tx) => goals.changeGoal(tx, paramId(c), input));
  });

  app.post('/api/payers', async (c) => {
    const input = await body(c, newPayer);
    return change(c, (tx, ws) => payers.addPayer(tx, ws, input));
  });
  app.patch('/api/payers/:id', async (c) => {
    const input = await body(c, payerChange);
    return change(c, (tx) => payers.changePayer(tx, paramId(c), input));
  });

  app.post('/api/categories', async (c) => {
    const input = await body(c, newCategory);
    return change(c, (tx, ws) => ledger.addCategory(tx, ws, input));
  });
  app.patch('/api/categories/:id', async (c) => {
    const input = await body(c, categoryChange);
    return change(c, (tx) => ledger.changeCategory(tx, paramId(c), input));
  });
  app.post('/api/accounts', async (c) => {
    const input = await body(c, newAccount);
    return change(c, (tx, ws) => ledger.addAccount(tx, ws, input));
  });
  app.patch('/api/accounts/:id', async (c) => {
    const input = await body(c, accountChange);
    return change(c, (tx) => ledger.changeAccount(tx, paramId(c), input));
  });
  app.post('/api/accounts/:id/balance', async (c) => {
    const input = await body(c, balanceChange);
    return change(c, (tx, ws) => ledger.correctBalance(tx, ws, paramId(c), input));
  });
  app.put('/api/accounts/:id/card', async (c) => {
    const input = await body(c, cardTerms);
    return change(c, (tx) => setTerms(tx, paramId(c), input));
  });
  app.all('/api/*', () => {
    throw new AppError('not-found');
  });

  if (webDir) {
    // File names under _expo and assets include a fingerprint, so they can be kept for good.
    app.use('*', async (c, next) => {
      await next();
      const forever = /^\/(_expo|assets)\//.test(c.req.path) && c.res.status === 200;
      c.header('Cache-Control', forever ? 'public, max-age=31536000, immutable' : 'no-cache');
    });
    app.use('*', serveStatic({ root: webDir }));
    app.get('*', serveStatic({ root: webDir, path: 'index.html' }));
  }

  app.onError((error, c) => {
    const code = known(error) ?? 'unexpected';
    // The kind of error only: messages from the database can contain amounts and names.
    if (code === 'unexpected') {
      const cause = error.cause as { code?: string } | undefined;
      log(`${c.req.method} ${routePath(c)}: ${error.name} ${cause?.code ?? ''}`.trim());
    }
    return c.json({ code }, new AppError(code).status);
  });

  return app;
}
