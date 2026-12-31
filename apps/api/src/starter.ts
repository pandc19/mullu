import { randomUUID } from 'node:crypto';
import type { Database } from '@mullu/db';
import { inWorkspace, schema } from '@mullu/db';
import type { Language } from '@mullu/i18n';
import { translate } from '@mullu/i18n';

/** Category and its subcategories. The app shows these in the user's language. */
const starters = {
  expense: [
    ['food', 'groceries', 'breakfast', 'lunch', 'dinner', 'snacks', 'drinks'],
    ['home', 'rent', 'electricity', 'water', 'gas', 'internet', 'phone'],
    [
      'transport',
      'fuel',
      'parking',
      'tolls',
      'taxi',
      'maintenance',
      'registration',
      'carInsurance',
    ],
    ['health', 'healthInsurance', 'medicine', 'doctor', 'dentist'],
    ['personal', 'gym', 'classes', 'hair', 'skin'],
    ['fun', 'goingOut', 'cinema', 'games', 'concerts'],
    ['subscriptions'],
    ['shopping', 'clothes', 'electronics', 'homeGoods'],
    ['projects', 'servers', 'software'],
    ['giving', 'gifts', 'donations'],
    ['education'],
    ['bank', 'fees', 'digitalTax', 'cardInsurance', 'taxes'],
    ['cash'],
    ['other'],
  ],
  income: [['salary'], ['freelance'], ['bonus'], ['interest'], ['paidBack'], ['otherIncome']],
} as const;

export interface NewWorkspace {
  name: string;
  currency: string;
  timeZone: string;
  language: Language;
}

/** Creates a workspace with its starter categories, and the person who owns it. */
export async function createWorkspace(db: Database, userId: string, input: NewWorkspace) {
  const workspaceId = randomUUID();
  await inWorkspace(db, workspaceId, async (tx) => {
    await tx.insert(schema.workspace).values({
      id: workspaceId,
      name: input.name,
      baseCurrency: input.currency,
      timeZone: input.timeZone,
      locale: input.language,
    });
    await tx.insert(schema.member).values({ workspaceId, userId });
    const rows = (['expense', 'income'] as const).flatMap((type) =>
      starters[type].flatMap(([main, ...subs]) => {
        const row = (key: typeof main | (typeof subs)[number], parentId: string | null) => ({
          id: randomUUID(),
          workspaceId,
          class: type,
          kind: 'category' as const,
          name: translate(input.language, `starter.${key}`),
          starterKey: key,
          parentId,
          currency: input.currency,
        });
        const parent = row(main, null);
        return [parent, ...subs.map((sub) => row(sub, parent.id))];
      }),
    );
    // One millisecond apart, so they are listed in the order above.
    const now = Date.now();
    await tx
      .insert(schema.account)
      .values(rows.map((row, i) => ({ ...row, createdAt: new Date(now - rows.length + i) })));
  });
  return workspaceId;
}

/** Gives a person an existing workspace, such as one filled by the importer. */
export function joinWorkspace(db: Database, userId: string, workspaceId: string) {
  return inWorkspace(db, workspaceId, async (tx) => {
    const [found] = await tx.select({ id: schema.workspace.id }).from(schema.workspace);
    if (!found) throw new Error('There is no workspace with that ID');
    await tx.insert(schema.member).values({ workspaceId, userId }).onConflictDoNothing();
  });
}
