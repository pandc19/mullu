import type { TextKey } from '@mullu/i18n';

/*
 * The order of the guide and, for each answer, the screen it is about. The texts are in
 * packages/i18n/src/guide.*.ts. A test fails when an answer is missing here.
 */

/** Where an answer leads, and the name of that screen. */
type Place = readonly [path: string, name: TextKey];
const add: Place = ['/', 'nav.add'];
const home: Place = ['/home', 'nav.home'];
const records: Place = ['/records', 'records.title'];
const accounts: Place = ['/accounts', 'nav.accounts'];
const settings: Place = ['/settings', 'nav.settings'];
const recurring: Place = ['/recurring', 'rules.title'];

export const guide = {
  daily: {
    add,
    change: records,
    card: add,
    cash: add,
    offline: null,
    data: settings,
  },
  accounts: {
    balance: accounts,
    total: accounts,
    invest: accounts,
    goals: ['/goals', 'goals.title'],
    cardDates: accounts,
    installments: add,
    hide: accounts,
  },
  repeat: { recurring, oneMonth: recurring, untilPaid: home, tax: add, incomeFee: add },
  others: { split: ['/owed', 'owed.title'], paidBack: add, monthly: ['/payers', 'payers.title'] },
  plan: {
    budget: ['/spending?view=budgets', 'spending.budgets'],
    aside: ['/spending?view=budgets', 'aside.title'],
    average: ['/spending?view=average', 'spending.average'],
    categories: ['/settings/expense', 'settings.spending'],
  },
} as const satisfies Record<string, Record<string, Place | null>>;

type Groups = typeof guide;
export type Group = keyof Groups;
export type Topic = { [G in Group]: keyof Groups[G] & string }[Group];

export const topicsOf = (group: Group) => Object.keys(guide[group]) as Topic[];

export const placeOf = (topic: Topic): Place | null =>
  (Object.assign({}, ...Object.values(guide)) as Record<Topic, Place | null>)[topic];
