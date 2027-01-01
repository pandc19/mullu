import { randomUUID } from 'node:crypto';
import { createAuth } from '@mullu/api/auth';
import { createPerson } from '@mullu/api/people';
import { connect } from '@mullu/db';
import type { Page } from '@playwright/test';
import { test as base, expect } from '@playwright/test';
import { appUrl, databaseUrl, secret } from './settings';

const password = 'a long test password';

/** Each test gets a person of its own, and an address of its own for the sign-in limit. */
const test = base.extend<{ email: string }>({
  email: async ({ context, page }, use, info) => {
    const email = `${randomUUID()}@example.com`;
    const { db, close } = connect(databaseUrl);
    await createPerson(db, createAuth({ db, secret, appUrl }), {
      name: 'Tester',
      email,
      password,
      workspace: {
        name: 'Test',
        currency: 'USD',
        timeZone: 'America/Guayaquil',
        language: 'en',
      },
    });
    await close();
    await context.setExtraHTTPHeaders({
      'cf-connecting-ip': `10.1.${info.workerIndex}.${Math.floor(Math.random() * 250)}`,
    });
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      // A failed request is part of some tests. Anything else, such as a blocked script, is a bug.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource'))
        problems.push(message.text());
    });
    await use(email);
    expect(problems).toEqual([]);
  },
});

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const exact = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choice = (page: Page, name: string | RegExp) => page.getByRole('radio', { name });
const go = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name }).click();
const type = async (page: Page, amount: string) => {
  for (const key of amount) await exact(page, key).click();
};

/** On Home, a category can be a card and a record at once. */
const recent = (page: Page) => page.getByRole('region', { name: 'Recent' });
const cards = (page: Page) => page.getByRole('region', { name: 'Categories' });

/** How a row dated today starts. */
const today = new RegExp(
  `^${new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'America/Guayaquil',
  })} `,
);
async function signIn(page: Page, email: string) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await button(page, 'Sign in').click();
}
async function addAccount(page: Page, name: string, kind: string, balance: string) {
  await go(page, 'Accounts');
  await button(page, 'New account').click();
  await page.getByLabel('Account name').fill(name);
  await choice(page, kind).click();
  await page.getByLabel(/How much/).fill(balance);
  await exact(page, 'Save').click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('a wrong password says so, and the right one opens the app', async ({ page, email }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('not the password');
  await button(page, 'Sign in').click();
  await expect(page.getByRole('alert')).toHaveText('That email and password don’t match');
  await page.getByLabel('Password').fill(password);
  await page.keyboard.press('Enter');
  await expect(page.getByText('First, tell Mullu where your money is.')).toBeVisible();
});

test('from the first account to the first expense', async ({ page, email }) => {
  await signIn(page, email);
  await button(page, 'New account').click();
  await page.getByLabel('Account name').fill('Bank');
  await page.getByLabel('How much is in it now?').fill('100');
  await page.keyboard.press('Enter');

  // The first account leads straight back to adding.
  await expect(button(page, 'Type an amount')).toBeVisible();
  await expect(page.getByRole('radio').nth(3)).toHaveText('Food');
  await type(page, '6.5');
  await choice(page, 'Food').click();
  await choice(page, 'Dinner').click();
  await button(page, 'Save $6.50').click();
  await expect(page.getByRole('status')).toContainText('Saved $6.50 in');
  await expect(choice(page, 'Food')).toHaveCount(1);
  await expect(choice(page, 'Food')).not.toBeChecked();
  await expect(button(page, 'Type an amount')).toBeVisible();

  await go(page, 'Home');
  await expect(page.getByText('Spent this month')).toBeVisible();
  await expect(page.getByText('$6.50', { exact: true })).toHaveCount(3);
  await go(page, 'Accounts');
  await expect(button(page, /^Bank/)).toContainText('$93.50');
  await page.reload();
  await expect(button(page, /^Bank/)).toContainText('$93.50');
});

test('the keyboard of a computer types the amount', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Add');
  await page.keyboard.type('12,5');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('75');
  await expect(button(page, 'Amount: $12.75')).toBeVisible();
});

test('trash, restore and repeat', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Add');
  await type(page, '3');
  await choice(page, 'Food').click();
  await button(page, 'Add a note').click();
  await page.getByLabel('Add a note').fill('Bakery');
  await button(page, 'Save $3.00').click();

  await button(page, 'Bakery $3.00').click();
  await expect(page.getByRole('status')).toContainText('Saved $3.00');
  await go(page, 'Home');
  await expect(button(page, /^Bakery/)).toHaveCount(2);

  await button(page, /^Bakery/)
    .first()
    .click();
  await button(page, 'Delete').click();
  await expect(button(page, /^Bakery/)).toHaveCount(1);
  await button(page, 'Undo').click();
  await expect(button(page, /^Bakery/)).toHaveCount(2);

  await button(page, /^Bakery/)
    .first()
    .click();
  await button(page, 'Delete').click();
  await button(page, 'See all').click();
  await expect(button(page, /^Bakery/)).toHaveCount(1);
  await button(page, 'Trash').click();
  await button(page, 'Restore').click();
  await expect(page.getByText('The trash is empty.')).toBeVisible();
  await button(page, 'Back').click();
  await expect(button(page, /^Bakery/)).toHaveCount(2);
});

test('a record is changed, and Undo changes it back', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Accounts');
  await addAccount(page, 'Visa', 'Credit card', '0');
  await go(page, 'Add');
  await type(page, '3');
  await choice(page, 'Food').click();
  await button(page, 'Save $3.00').click();
  await go(page, 'Home');
  await recent(page).getByRole('button', { name: /^Food/ }).click();
  await expect(button(page, 'Save changes')).toBeDisabled();
  await page.getByLabel('Amount').fill('4.50');
  await expect(button(page, /^Does it repeat/)).toBeHidden();
  await page.getByLabel('Note').fill('Bakery');
  await button(page, /^Account/).click();
  await choice(page, 'Visa').click();
  await button(page, /^Category/).click();
  await choice(page, 'Breakfast').click();
  await button(page, 'Done').click();
  await button(page, 'Save changes').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(button(page, /^Bakery/)).toContainText('Breakfast, Visa');
  await expect(button(page, /^Bakery/)).toContainText('$4.50');
  await button(page, 'Undo').click();
  await expect(recent(page).getByRole('button', { name: /^Food/ })).toContainText('$3.00');
  await expect(recent(page).getByRole('button', { name: /^Food/ })).toContainText('Bank');
});

test('a record is found and changed from the search', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Add');
  for (const [amount, name] of [
    ['3', 'Panadería'],
    ['8', 'Cinema'],
  ] as const) {
    await type(page, amount);
    await choice(page, 'Food').click();
    await button(page, 'Add a note').click();
    await page.getByLabel('Add a note').fill(name);
    await button(page, `Save $${amount}.00`).click();
    await expect(button(page, 'Amount: $0')).toBeVisible();
  }
  await go(page, 'Home');
  await button(page, 'Search').click();
  await expect(page.getByRole('searchbox', { name: 'Search' })).toBeFocused();
  await page.getByRole('searchbox', { name: 'Search' }).fill('panaderia');
  await expect(page.getByText('1 record', { exact: true })).toBeVisible();
  await expect(button(page, /^Cinema/)).toBeHidden();
  await button(page, /^Panadería/).click();
  await page.getByLabel('Amount').fill('5');
  await button(page, 'Save changes').click();
  await expect(button(page, /^Panadería/)).toContainText('$5.00');
  await page.getByRole('searchbox', { name: 'Search' }).fill('food');
  await expect(page.getByText('2 records')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search' }).fill('zzz');
  await expect(page.getByText('Nothing found')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search' }).fill('');
  await expect(button(page, /^Cinema/)).toBeVisible();
});

test('a transfer gets a fee afterwards', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Accounts');
  await addAccount(page, 'Savings', 'Savings', '0');
  await go(page, 'Add');
  await choice(page, 'Transfer').click();
  await type(page, '20');
  await button(page, 'Save $20.00').click();
  await go(page, 'Home');
  await button(page, /^Transfer/).click();
  await button(page, /^Fee/).click();
  await page.getByLabel('How much did the bank take?').fill('0.40');
  await button(page, /^Category/).click();
  await choice(page, 'Card insurance').click();
  await exact(page, 'Done').click();
  await exact(page, 'Done').click();
  await button(page, 'Save changes').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await go(page, 'Accounts');
  await expect(button(page, /^Bank/)).toContainText('$79.60');
});

test('paying the card is not spending', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await addAccount(page, 'Visa', 'Credit card', '30');
  await expect(button(page, /^Visa/)).toContainText('You owe$30.00');
  await go(page, 'Add');
  await choice(page, 'Transfer').click();
  await type(page, '20');
  await button(page, /^From:/).click();
  await choice(page, 'Bank').click();
  await button(page, /^To:/).click();
  await choice(page, 'Visa').click();
  await button(page, 'Add a fee').click();
  await page.getByLabel('How much did the bank take?').fill('0.40');
  await exact(page, 'Done').click();
  await button(page, 'Save $20.40').click();
  await go(page, 'Accounts');
  await expect(button(page, /^Visa/)).toContainText('You owe$10.00');
  await expect(button(page, /^Bank/)).toContainText('$79.60');
  await go(page, 'Home');
  await expect(cards(page).getByRole('button')).toHaveText(['Bank and taxes$0.40']);
});

test('accounts are grouped, and one can move to another section', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await addAccount(page, 'Rainy day', 'Bank', '40');
  await addAccount(page, 'Visa', 'Credit card', '30');
  const section = (name: string) => page.getByRole('group', { name });
  await expect(section('Everyday')).toContainText('$140.00');
  await expect(section('Credit cards').getByRole('button')).toHaveCount(1);
  await button(page, /^Rainy day/).click();
  await exact(page, 'Edit').click();
  // A place that holds money can't become a debt.
  await expect(page.getByRole('dialog').getByRole('radio')).toHaveCount(4);
  await choice(page, 'Savings').click();
  await exact(page, 'Save').click();
  await button(page, 'Back').click();
  await expect(section('Savings')).toContainText('$40.00');
  await button(page, /^Rainy day/).click();
  await exact(page, 'Edit').click();
  await exact(page, 'Hide').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await button(page, 'Back').click();
  await expect(section('Savings')).toHaveCount(0);
  await button(page, 'Hidden accounts (1)').click();
  await expect(button(page, /^Rainy day/)).toBeVisible();
});

test('the account to use first is already chosen, and one can stay out of the total', async ({
  page,
  email,
}) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await addAccount(page, 'Visa', 'Credit card', '30');
  await addAccount(page, 'Fund', 'Investment', '500');
  await expect(page.getByText('$70.00', { exact: true })).toBeVisible();
  await expect(page.getByText('Investments, not included: $500.00')).toBeVisible();
  await button(page, /^Visa/).click();
  await exact(page, 'Edit').click();
  await page.getByRole('checkbox', { name: 'Use first when adding a record' }).click();
  await exact(page, 'Save').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('/');
  await expect(button(page, /Visa/)).toBeVisible();
});

test('an account opens with its own records', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await addAccount(page, 'Visa', 'Credit card', '30');
  await go(page, 'Add');
  await choice(page, 'Transfer').click();
  await type(page, '20');
  await button(page, /^From:/).click();
  await choice(page, 'Bank').click();
  await button(page, /^To:/).click();
  await choice(page, 'Visa').click();
  await button(page, 'Save $20.00').click();
  await go(page, 'Accounts');
  await button(page, /^Visa/).click();
  await expect(page.getByRole('heading', { name: 'Visa' })).toBeVisible();
  await expect(button(page, /^Transfer/)).toContainText('+$20.00');
  await expect(page.getByText('Out $0.00, in $20.00')).toBeVisible();

  await button(page, 'Back').click();
  await button(page, /^Bank/).click();
  await button(page, /^Transfer/).click();
  await button(page, 'Delete').click();
  await expect(page.getByText('Nothing in this month.')).toBeVisible();
  await expect(page.getByText('$100.00')).toBeVisible();
});

test('an account gets an icon, then a picture that shows on its records', async ({
  page,
  email,
}) => {
  const pictures = page.locator('img[src^="/api/images/"]');
  const choosePicture = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
    await button(page, 'Change icon or picture').click();
    const picker = page.waitForEvent('filechooser');
    await button(page, 'Use my own picture').click();
    const chooser = await picker;
    // An iPhone loses the choice when the input is not in the page.
    const input = page.locator('input[type=file]');
    await expect(input).toHaveCount(1);
    await chooser.setFiles(file);
    await expect(input).toHaveCount(0);
  };
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Accounts');
  await button(page, /^Cash/).click();
  await exact(page, 'Edit').click();
  await button(page, 'Change icon or picture').click();
  await choice(page, 'Wallet').click();
  await choice(page, 'Violet').click();
  await exact(page, 'Save').click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await exact(page, 'Edit').click();
  await choosePicture({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('not one') });
  await expect(page.getByRole('alert')).toContainText('can’t be read');
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click();
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="teal"/></svg>';
  await choosePicture({ name: 'a.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await expect(page.getByRole('dialog').locator('img[src^="data:image/jpeg"]')).toHaveCount(1);
  await exact(page, 'Save').click();
  await expect(pictures).toHaveCount(1);
  expect(
    await pictures.evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth)),
  ).toBe(128);

  await go(page, 'Add');
  await type(page, '3');
  await choice(page, 'Food').click();
  await button(page, 'Save $3.00').click();
  await go(page, 'Home');
  await expect(button(page, /^Food/).locator(pictures)).toHaveCount(1);

  // Choosing an icon takes the picture away.
  await go(page, 'Accounts');
  await button(page, /^Cash/).click();
  await exact(page, 'Edit').click();
  await button(page, 'Change icon or picture').click();
  await choice(page, 'Star').click();
  await exact(page, 'Save').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(pictures).toHaveCount(0);
});

test('a balance is corrected with a record, or without one', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Visa', 'Credit card', '200');
  await go(page, 'Accounts');
  await button(page, /^Visa/).click();

  await button(page, 'Correct balance').click();
  await page.getByLabel('How much do you really owe?').fill('225.50');
  await expect(page.getByText('Difference: +$25.50')).toBeVisible();
  await exact(page, 'Save').click();
  await expect(page.getByText('$225.50')).toBeVisible();
  await expect(button(page, /Balance adjustment/)).toBeVisible();
  await exact(page, 'Undo').click();
  await expect(page.getByText('$200.00')).toBeVisible();

  await button(page, 'Correct balance').click();
  await page.getByLabel('How much do you really owe?').fill('225.50');
  await choice(page, 'Only change it').click();
  await exact(page, 'Save').click();
  await expect(page.getByText('$225.50')).toBeVisible();
  await expect(button(page, /Balance adjustment/)).toBeHidden();
  await exact(page, 'Undo').click();
  await expect(page.getByText('$200.00')).toBeVisible();
});

test('an investment shows its profit after correcting its balance', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Fund', 'Investment', '100');
  await go(page, 'Accounts');
  await button(page, /^Fund/).click();
  await expect(page.getByText('Invested: $100.00')).toBeVisible();
  await button(page, 'Correct balance').click();
  await page.getByLabel('How much is really in it?').fill('130');
  await expect(page.getByText('The difference is shown as gained or lost.')).toBeVisible();
  await exact(page, 'Save').click();
  await expect(page.getByText('Gained: $30.00')).toBeVisible();
});

test('the data can be downloaded', async ({ page, email }) => {
  await signIn(page, email);
  await go(page, 'Settings');
  const download = page.waitForEvent('download');
  await button(page, 'Download my data').click();
  expect((await download).suggestedFilename()).toMatch(/^mullu-\d{4}-\d\d-\d\d\.xlsx$/);
  await expect(button(page, 'Download my data')).toBeVisible();
});

test('older records are found month by month', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Add');
  await type(page, '4');
  await choice(page, 'Food').click();
  await button(page, 'Date: Today').click();
  await button(page, 'Previous month').click();
  await button(page, / 1$/).first().click();
  await button(page, 'Save $4.00').click();
  await go(page, 'Home');
  await button(page, 'See all').click();
  await expect(page.getByText('Nothing in this month.')).toBeVisible();
  await button(page, 'Previous month').click();
  await expect(button(page, /^Food/)).toContainText('$4.00');
  await expect(button(page, 'Previous month')).toBeDisabled();
});

test('a name already in use is explained where it is typed', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Accounts');
  await button(page, 'New account').click();
  await page.getByLabel('Account name').fill('cash');
  await exact(page, 'Save').click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('already');
});

test('a new category is chosen at once, and can be renamed and hidden', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Add');
  await type(page, '15');
  await button(page, 'New category').click();
  await page.getByLabel('Category name').fill('Pets');
  await page.keyboard.press('Enter');
  await expect(choice(page, 'Pets')).toBeChecked();
  await button(page, 'New in Pets').click();
  await page.getByLabel('Category name').fill('Vet');
  await page.keyboard.press('Enter');
  await expect(choice(page, 'Vet')).toBeChecked();
  await button(page, 'Save $15.00').click();

  await go(page, 'Settings');
  await button(page, /^Spending categories/).click();
  await button(page, /^Pets/).click();
  await exact(page, 'Vet').click();
  await expect(page.getByRole('dialog')).toContainText('Used in 1 record');
  await page.getByLabel('Category name').fill('Doctor');
  await exact(page, 'Save').click();
  await button(page, /^Pets/).click();
  await exact(page, 'Doctor').click();
  await exact(page, 'Hide').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await go(page, 'Home');
  await expect(button(page, /^Doctor/)).toContainText('$15.00');
});

test('without a connection, a record waits on the device and is saved once', async ({
  page,
  email,
}) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  const unsent = page.getByRole('region', { name: 'Waiting to be sent' });
  // The server saves it, but the answer never arrives.
  await page.route('**/api/records', async (route) => {
    await route.fetch();
    await route.abort();
  });
  const spend = async (amount: string, category: string) => {
    await go(page, 'Add');
    await type(page, amount);
    await choice(page, category).click();
    await button(page, `Save $${amount}.00`).click();
    await expect(page.getByRole('status')).toContainText('No connection. Kept on this device');
  };
  await spend('9', 'Fun');
  await spend('4', 'Food');
  await button(page, 'Undo').click();
  await expect(page.getByRole('status')).toContainText('It will not be sent');
  await go(page, 'Home');
  await expect(unsent.getByRole('button')).toHaveText([/^Fun.*\$9\.00$/]);

  await page.unroute('**/api/records');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(unsent).toBeHidden();
  await expect(recent(page).getByRole('button', { name: /^Fun/ })).toHaveCount(1);
  await expect(recent(page).getByRole('button', { name: /^Food/ })).toHaveCount(0);
  await go(page, 'Accounts');
  await expect(button(page, /^Cash/)).toContainText('$41.00');
});

test('the app opens without a connection, and a refused record waits for the user', async ({
  page,
  context,
  email,
}) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.goto('/home');
  await expect(page.getByText(/^No connection\. This is how things were on/)).toBeVisible();
  await go(page, 'Add');
  await type(page, '7');
  await choice(page, 'Food').click();
  await button(page, 'Save $7.00').click();
  await page.reload();
  await go(page, 'Home');
  const unsent = page.getByRole('region', { name: 'Waiting to be sent' });
  await expect(unsent.getByRole('button', { name: /^Food/ })).toContainText('$7.00');

  await page.route('**/api/records', (route) =>
    route.fulfill({ status: 404, json: { code: 'not-found' } }),
  );
  await context.setOffline(false);
  await unsent.getByRole('button', { name: /Could not be saved/ }).click();
  await expect(page.getByRole('dialog')).toContainText('That no longer exists');
  await page.unroute('**/api/records');
  await button(page, 'Try again').click();
  await expect(unsent).toBeHidden();
  await expect(recent(page).getByRole('button', { name: /^Food/ })).toContainText('$7.00');
  await expect(page.getByText(/^No connection/)).toBeHidden();

  // Nothing of it stays once they sign out.
  await go(page, 'Settings');
  await button(page, 'Sign out').click();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('book'))).toBeNull();
});

test('deletes an account, keeps its records and brings it back', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await addAccount(page, 'Old bank', 'Bank', '50');
  await go(page, 'Add');
  await type(page, '8');
  await button(page, /^Paid with/).click();
  await choice(page, 'Old bank').click();
  await choice(page, 'Food').click();
  await button(page, 'Save $8.00').click();
  await go(page, 'Accounts');
  await expect(page.getByText('$142.00').first()).toBeVisible();
  await button(page, /^Old bank/).click();
  await button(page, 'Edit').click();
  await exact(page, 'Delete').click();
  await expect(page.getByRole('dialog')).toContainText('$42.00 will no longer count');
  await button(page, 'Delete account').click();
  await expect(button(page, /^Old bank/)).toHaveCount(0);
  await expect(button(page, /^Hidden accounts/)).toHaveCount(0);
  await go(page, 'Home');
  await expect(recent(page).getByRole('button', { name: /^Food/ })).toContainText('Old bank');
  await recent(page).getByRole('button', { name: 'See all' }).click();
  await button(page, 'Trash').click();
  await button(page, 'Restore').click();
  await go(page, 'Accounts');
  await expect(button(page, /^Old bank/)).toContainText('$42.00');
});

test('the guide answers in the words of the app, and where the question comes up', async ({
  page,
  email,
}) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Settings');
  await button(page, 'How to use Mullu').click();
  await expect(button(page, 'How do budgets work?')).toBeVisible();
  const dialog = page.getByRole('dialog');
  // Every answer, without a name of the app left to fill in.
  const questions = await page.getByRole('button', { name: /\?$/ }).all();
  expect(questions.length).toBeGreaterThan(10);
  for (const question of questions) {
    await question.click();
    await expect(dialog).toContainText(/\w/);
    await expect(dialog).not.toContainText(/[<>]/);
    await button(page, 'Close').click();
    await expect(dialog).toBeHidden();
  }
  await button(page, 'How do I pay my credit card?').click();
  await expect(dialog).toContainText('choose “Transfer”');
  await button(page, 'Go to Add').click();

  await choice(page, 'Transfer').click();
  await type(page, '5');
  await button(page, 'How do I pay my credit card?').click();
  await button(page, 'Close').click();
  await expect(button(page, 'Amount: $5')).toBeVisible();
});

test('a day from the calendar', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Add');
  await button(page, 'Date: Today').click();
  await choice(page, 'Yesterday').click();
  await expect(button(page, 'Date: Today')).toHaveCount(0);
  await button(page, /^Date:/).click();
  await button(page, 'Previous month').click();
  await button(page, / 1$/).first().click();
  await expect(button(page, /^Date: .* 1\b/)).toBeVisible();
});

test('a subscription from the list of services', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Card', 'Credit card', '0');
  await go(page, 'Home');
  await button(page, 'Recurring payments').click();
  await button(page, 'New recurring payment').click();
  await expect(button(page, 'Netflix')).toBeVisible();
  await button(page, 'Netflix').click();
  await expect(choice(page, 'Subscriptions')).toBeChecked();
  await type(page, '9.99');
  await button(page, 'Save $9.99, every month').click();
  await expect(page.getByRole('status')).toContainText('Netflix now repeats: every month');
  // Saved once, and the screen is ready for an ordinary record.
  await expect(button(page, 'Type an amount')).toBeVisible();
  await expect(choice(page, 'Subscriptions')).not.toBeChecked();

  await go(page, 'Home');
  await expect(page.getByText('Coming up: $9.99')).toBeVisible();
  // The one paid today and the next one.
  await expect(button(page, /^Netflix/)).toHaveCount(2);
  await button(page, /^Netflix/)
    .last()
    .click();
  await expect(page.getByText('Every month. Record it for me')).toBeVisible();
  await expect(button(page, /Upcoming/)).toHaveCount(3);
});

test('what is left to spend until the next salary', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '400');
  await addAccount(page, 'Card', 'Credit card', '100');
  const repeat = async (kind: string, name: string, category: string, amount: string) => {
    await go(page, 'Add');
    await choice(page, kind).click();
    await type(page, amount);
    await choice(page, category).click();
    await button(page, 'Does it repeat? Once').click();
    await choice(page, 'Every week').click();
    await exact(page, 'Done').click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await button(page, /^Save \$/).click();
    await expect(page.getByRole('status')).toContainText('now repeats');
  };
  // Both are recorded today, and come again in a week.
  await repeat('Expense', 'Gym', 'Health', '20');
  await go(page, 'Home');
  await expect(button(page, /^To spend in the next 31 days/)).toContainText('$200.00');
  await repeat('Income', 'Work', 'Salary', '70');
  await go(page, 'Home');
  const left = button(page, /^To spend until you’re paid/);
  await expect(left).toContainText('$350.00');
  await expect(left).toContainText('About $50.00 a day');
  await left.click();
  await expect(page.getByRole('dialog')).toContainText('-$100.00');
});

test('repeating while adding, and undoing it', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '1000');
  await go(page, 'Add');
  await type(page, '30');
  await choice(page, 'Home').click();
  await button(page, 'Does it repeat? Once').click();
  await choice(page, 'Every month').click();
  await choice(page, 'Ask me first').click();
  await exact(page, 'Done').click();
  await page.getByLabel('Name', { exact: true }).fill('Internet');
  await button(page, 'Save $30.00, every month').click();
  await button(page, 'Undo').click();
  await go(page, 'Home');
  await expect(button(page, /^Internet/)).toHaveCount(0);
  await go(page, 'Accounts');
  await expect(button(page, /^Bank/)).toContainText('$1,000.00');
});

test('a month is deleted and comes back, and a new price leaves the past alone', async ({
  page,
  email,
}) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '1000');
  await go(page, 'Add');
  await type(page, '20');
  await choice(page, 'Health').click();
  await button(page, 'Add a note').click();
  await page.getByLabel('Add a note').fill('Gym');
  await button(page, 'Save $20.00').click();

  // An ordinary record can start to repeat.
  await go(page, 'Home');
  await button(page, /^Gym/).click();
  await button(page, 'Does it repeat? Once').click();
  await choice(page, 'Every month').click();
  await expect(page.getByText('Coming up: $20.00')).toBeVisible();
  await button(page, /^Gym/).last().click();

  const paid = button(page, today);
  await paid.click();
  await button(page, 'Delete this one').click();
  await expect(paid).toContainText('Skipped');
  await go(page, 'Accounts');
  await expect(button(page, /^Bank/)).toContainText('$1,000.00');
  await go(page, 'Home');
  await button(page, /^Gym/).click();
  await button(page, 'See all its payments').click();
  await paid.click();
  await button(page, 'Restore it').click();
  await expect(paid).not.toContainText('Skipped');

  await button(page, /Upcoming/)
    .first()
    .click();
  await page.getByLabel('Amount').fill('25');
  await button(page, 'Save changes').click();
  await expect(choice(page, /^This and future ones/)).toBeChecked();
  await button(page, 'Save changes').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(button(page, /Upcoming/).last()).toContainText('$25.00');
  await expect(paid).toContainText('$20.00');
  await button(page, 'Undo').click();
  await expect(button(page, /Upcoming/).last()).toContainText('$20.00');

  await button(page, 'Edit').click();
  await page.getByLabel('Next amount').fill('22');
  await exact(page, 'Save').click();
  await expect(button(page, /Upcoming/).last()).toContainText('$22.00');
  await expect(paid).toContainText('$20.00');
  await button(page, 'Edit').click();
  await exact(page, 'Stop').click();
  await expect(button(page, /Upcoming/)).toHaveCount(0);
  await expect(paid).toContainText('$20.00');
  await go(page, 'Home');
  await go(page, 'Settings');
  await button(page, /^Recurring payments/).click();
  await button(page, 'Stopped payments (1)').click();
  await button(page, /^Gym/).click();
  await button(page, 'Start again').click();
  await expect(button(page, /Upcoming/)).toHaveCount(3);

  // Deleted for good: what was paid is an ordinary record again.
  await button(page, 'Edit').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('status')).toContainText('Deleted. Its past records stay');
  await expect(button(page, /^Gym/)).toHaveCount(0);
  await go(page, 'Home');
  await button(page, /^Gym/).click();
  await expect(page.getByText('Does it repeat?')).toBeVisible();
});

test('a transfer that starts later is recorded early', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '1000');
  await addAccount(page, 'Safe', 'Savings', '0');
  await go(page, 'Add');
  await choice(page, 'Transfer').click();
  await type(page, '100');
  await button(page, 'Does it repeat? Once').click();
  await choice(page, 'Every 2 weeks').click();
  await exact(page, 'Done').click();
  await page.getByLabel('Name', { exact: true }).fill('Saving up');
  await button(page, /^First payment/).click();
  await button(page, 'Next month').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /\b15\b/ })
    .click();
  await expect(page.getByText(/^Starts /)).toBeVisible();
  await button(page, 'Save $100.00, every 2 weeks').click();
  await go(page, 'Accounts');
  await expect(button(page, /^Safe/)).toContainText('$0.00');
  await go(page, 'Home');
  await button(page, 'Recurring payments').click();
  await expect(button(page, 'New recurring payment')).toBeVisible();
  await button(page, /^Saving up/).click();
  await button(page, /Upcoming/)
    .first()
    .click();
  await button(page, 'Record it today').click();
  await expect(button(page, today)).toContainText('$100.00');
  await go(page, 'Accounts');
  await expect(button(page, /^Safe/)).toContainText('$100.00');
});

test('all the records of an account, by month', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Add');
  await type(page, '4');
  await choice(page, 'Food').click();
  await button(page, 'Date: Today').click();
  await button(page, 'Previous month').click();
  await button(page, / 1$/).first().click();
  await button(page, 'Save $4.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await type(page, '5');
  await choice(page, 'Home').click();
  await button(page, 'Save $5.00').click();
  await go(page, 'Accounts');
  await button(page, /^Cash/).click();
  await expect(button(page, /^Home/)).toBeVisible();
  await expect(button(page, /^Food/)).toBeHidden();
  await choice(page, 'All').click();
  await expect(button(page, /^Home/)).toContainText('$5.00');
  await expect(button(page, /^Food/)).toContainText('$4.00');
  await expect(page.getByText('Out $4.00, in $0.00')).toBeVisible();
});

test('Home has a card for each category, and money from others asks who', async ({
  page,
  email,
}) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Add');
  await type(page, '30');
  await choice(page, 'Food').click();
  await choice(page, 'Dinner').click();
  await button(page, 'Save $30.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await choice(page, 'Income').click();
  await type(page, '12');
  await choice(page, 'Paid by others').click();
  await page.getByLabel('Who paid you?').fill('Alex, pizza');
  await button(page, 'Save $12.00').click();

  await go(page, 'Home');
  await expect(button(page, /^Alex, pizza/)).toContainText('+$12.00');
  await expect(cards(page).getByRole('button')).toHaveText(['Food$30.00']);
  await choice(page, 'Income').click();
  await cards(page)
    .getByRole('button', { name: /^Paid by/ })
    .click();
  await expect(page.getByText('Received $12.00')).toBeVisible();
  await expect(button(page, /^Alex, pizza/)).toBeVisible();
});

test('a subscription with its tax and what the bank takes', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Settings');
  await button(page, /^Recurring payments/).click();
  await button(page, 'New recurring payment').click();
  await button(page, 'Netflix').click();
  await type(page, '10');
  await button(page, 'Add tax or fee').click();
  await page.getByRole('checkbox', { name: 'Tax on digital services, 15%: $1.50' }).click();
  await page.getByLabel('Fee, insurance or other cost').fill('0.35');
  await expect(page.getByText('Total: $11.85')).toBeVisible();
  await exact(page, 'Done').click();
  await button(page, 'Save $11.85, every month').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await go(page, 'Accounts');
  await expect(button(page, /^Bank/)).toContainText('$88.15');
  await go(page, 'Settings');
  await button(page, /^Recurring payments/).click();
  await expect(button(page, /^Netflix/)).toContainText('$11.85');

  // This month the bank took something else.
  await button(page, /^Netflix/).click();
  await button(page, today).click();
  await button(page, /^Tax or fee/).click();
  await page.getByLabel('Fee, insurance or other cost').fill('');
  await exact(page, 'Done').click();
  await button(page, 'Save changes').click();
  await expect(choice(page, /^Only this one/)).toBeChecked();
  await button(page, 'Save changes').click();
  await expect(button(page, today)).toContainText('$11.50');
  await expect(button(page, /Upcoming/).first()).toContainText('$11.85');
  await go(page, 'Home');
  await expect(recent(page).getByRole('button', { name: /^Netflix/ })).toContainText('with $1.50');
  await expect(cards(page).getByRole('button')).toHaveText([
    'Subscriptions$10.00',
    'Bank and taxes$1.50',
  ]);
});

test('a card says what to pay and by when, and paying it is two taps', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '500');
  await addAccount(page, 'Visa', 'Credit card', '120');
  await button(page, /^Visa/).click();
  await button(page, 'Add its limit and dates').click();
  await page.getByLabel('Credit limit').fill('1000');
  await page.getByLabel('Cut-off day').fill('15');
  await expect(exact(page, 'Save')).toBeDisabled();
  await page.getByLabel('Last day to pay').fill('5');
  await expect(page.getByText(/^What you bought up to .* 15/)).toBeVisible();
  await exact(page, 'Save').click();
  await expect(page.getByText('$880.00 available')).toBeVisible();
  await go(page, 'Home');
  await expect(button(page, /^Pay Visa/)).toContainText('$120.00');
  await button(page, /^Pay Visa/).click();
  await button(page, 'Record the payment').click();
  await expect(button(page, /^From:/)).toContainText('Bank');
  await expect(button(page, /^To:/)).toContainText('Visa');
  await button(page, 'Save $120.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await go(page, 'Home');
  await expect(button(page, /^Pay Visa/)).toHaveCount(0);
  await go(page, 'Accounts');
  await button(page, /^Visa/).click();
  await expect(page.getByText('Nothing to pay from the last statement')).toBeVisible();
});

test('a purchase in installments counts a part each month', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Visa', 'Credit card', '0');
  await go(page, 'Add');
  await type(page, '600');
  await choice(page, 'Food').click();
  await button(page, 'Pay in installments').click();
  await choice(page, '6').click();
  await expect(page.getByText('6 months of $100.00')).toBeVisible();
  await page.getByLabel('What the bank charges each month').fill('90');
  await expect(page.getByRole('alert')).toHaveText('6 months of $90 don’t cover $600.00');
  await expect(exact(page, 'Done')).toBeDisabled();
  await page.getByLabel('What the bank charges each month').fill('108');
  await expect(page.getByText('Interest: $48.00 in total')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'First month' }).getByRole('radio').first().click();
  await exact(page, 'Done').click();
  await expect(button(page, '6 months of $108.00')).toBeVisible();
  await button(page, 'Save $600.00').click();
  await go(page, 'Home');
  await expect(cards(page).getByRole('button')).toHaveText([/^Food\$100.00/, /\$8.00/]);

  // The card shows what is left, and how to undo it.
  await go(page, 'Accounts');
  await button(page, /^Visa/).click();
  const list = page.getByRole('region', { name: 'Installments', exact: true });
  await expect(list).toContainText('$500.00 of what you owe is for later months');
  await expect(list.getByRole('button')).toContainText('Food');
  await list.getByRole('button').click();
  await expect(page.getByRole('dialog')).toContainText('5 months to come');
  await button(page, 'Take out of installments').click();
  await expect(list).toHaveCount(0);

  // The same purchase again, as if the bank had put it with others.
  await button(page, 'Group purchases in installments').click();
  await page.getByRole('checkbox', { name: /^Food, \$600.00/ }).click();
  await page.getByLabel('Name (optional)').fill('January');
  await button(page, 'Continue').click();
  await choice(page, 'Other').click();
  await page.getByLabel('Number of months').fill('10');
  await exact(page, 'Done').click();
  await expect(list.getByRole('button')).toContainText('January');
  await expect(list.getByRole('button')).toContainText('0 of 10');
});

test('savings goals fill from the account, one after another', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '500');
  await go(page, 'Accounts');
  await button(page, /^Savings goals/).click();
  await button(page, 'New goal').click();
  // The account is made on the way.
  await page.getByLabel('Account name').fill('Piggy');
  await expect(choice(page, 'Savings')).toBeChecked();
  await page.getByLabel(/How much/).fill('300');
  await exact(page, 'Save').click();
  await page.getByLabel('What are you saving for?').fill('Trip');
  await page.getByLabel('How much do you need?').fill('200');
  await exact(page, 'Save').click();
  await expect(button(page, /^Trip/)).toContainText('You have it all');

  await button(page, 'New goal').click();
  await page.getByLabel('What are you saving for?').fill('Phone');
  await page.getByLabel('How much do you need?').fill('900');
  await button(page, /^By when/).click();
  await page.getByRole('radio', { name: /^20/ }).nth(1).click();
  await choice(page, 'June').click();
  await exact(page, 'Save').click();
  const phone = button(page, /^Phone/);
  await expect(phone).toContainText('$100.00 of $900.00');
  await expect(phone).toContainText(/Save \$\d+\.\d\d a month to have it by June/);
  await phone.click();
  await button(page, 'Fill this one first').click();
  await expect(phone).toContainText('$300.00 of $900.00');

  await go(page, 'Accounts');
  await button(page, /^Piggy/).click();
  await expect(button(page, /^Trip/)).toContainText('$200.00 to go');
  await phone.click();
  await button(page, 'Remove this goal').click();
  await expect(phone).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(phone).toBeVisible();
});

test('a salary from which the bank takes a fee', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Add');
  await choice(page, 'Income').click();
  await type(page, '1000');
  await choice(page, 'Salary').click();
  await button(page, 'Add a fee').click();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByLabel('How much did the bank take?').fill('1000');
  await expect(exact(page, 'Done')).toBeDisabled();
  await page.getByLabel('How much did the bank take?').fill('20');
  await expect(page.getByText('You receive: $980.00')).toBeVisible();
  await exact(page, 'Done').click();
  await expect(button(page, 'Fee: $20.00')).toBeVisible();
  await button(page, 'Save $980.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();

  await go(page, 'Home');
  await expect(page.getByText('Received this month: $1,000.00')).toBeVisible();
  const salary = recent(page).getByRole('button', { name: /^Salary/ });
  await expect(salary).toContainText('after a fee of $20.00');
  await expect(salary).toContainText('+$980.00');
  await salary.click();
  await button(page, /^Fee/).click();
  await page.getByLabel('How much did the bank take?').fill('25');
  await exact(page, 'Done').click();
  await button(page, 'Save changes').click();
  await expect(salary).toContainText('+$975.00');
});

test('others pay their part of an expense, from it or from Add', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Add');
  await type(page, '30');
  await choice(page, 'Food').click();
  await button(page, 'Add a note').click();
  await page.getByLabel('Add a note').fill('Dinner out');
  await button(page, 'Save $30.00').click();

  await go(page, 'Home');
  await button(page, /^Dinner out/).click();
  await button(page, /^Someone paid me for this/).click();
  await page.getByLabel('How much did they pay you?').fill('10');
  await page.getByLabel('Who paid you?').fill('Alex');
  await button(page, 'Save $10.00').click();
  await expect(button(page, /^Dinner out/)).toContainText('Paid back $10.00, $20.00 is yours');
  await expect(button(page, /^Alex/)).toContainText('for Dinner out');
  await expect(cards(page).getByRole('button')).toHaveText(['Food$20.00']);

  await go(page, 'Add');
  await choice(page, 'Income').click();
  await type(page, '5');
  await choice(page, 'Paid by others').click();
  await page.getByLabel('Who paid you?').fill('Sam');
  await button(page, /^What is it for/).click();
  await button(page, /^Dinner out/).click();
  await button(page, 'Save $5.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await go(page, 'Home');
  await expect(cards(page).getByRole('button')).toHaveText(['Food$15.00']);

  // For none after all: it is income again, and Undo links it back.
  await button(page, /^Sam/).click();
  await button(page, /^What is it for/).click();
  await button(page, 'Nothing in particular').click();
  await button(page, 'Save changes').click();
  await expect(cards(page).getByRole('button')).toHaveText(['Food$20.00']);
  await expect(page.getByText('Received this month: $5.00')).toBeVisible();
  await button(page, 'Undo').click();
  await expect(cards(page).getByRole('button')).toHaveText(['Food$15.00']);

  // Or for a whole category, when it covers several things.
  await button(page, /^Sam/).click();
  await button(page, /^What is it for/).click();
  await choice(page, 'A category').click();
  await choice(page, 'Food').click();
  await button(page, 'Done').click();
  await button(page, 'Save changes').click();
  await expect(button(page, /^Dinner out/)).toContainText('$20.00 is yours');
  await expect(cards(page).getByRole('button')).toHaveText(['Food$15.00']);
  await expect(page.getByRole('dialog')).toBeHidden();
  await go(page, 'Add');
  await choice(page, 'Income').click();
  await type(page, '2');
  await choice(page, 'Paid by others').click();
  await button(page, /^What is it for/).click();
  await choice(page, 'A category').click();
  await choice(page, 'Food').click();
  await button(page, 'Done').click();
  await button(page, 'Save $2.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await go(page, 'Home');
  await expect(cards(page).getByRole('button')).toHaveText(['Food$13.00']);
});

test('an expense is split, and each one pays their part', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Add');
  await type(page, '60');
  await choice(page, 'Food').click();
  await expect(button(page, 'Split it')).toBeInViewport({ ratio: 1 });
  await button(page, 'Split it').click();
  for (const name of ['Alex', 'Sam']) {
    if (name === 'Sam') await button(page, 'New person').click();
    await page.getByLabel('Name of the person').fill(name);
    await page.keyboard.press('Enter');
  }
  const part = (name: string) => page.getByRole('textbox', { name });
  await expect(part('Alex')).toHaveValue('20.00');
  await part('Sam').fill('70');
  await expect(exact(page, 'Done')).toBeDisabled();
  await part('Sam').fill('30');
  await expect(part('Alex')).toHaveValue('15.00');
  await expect(page.getByText('Your part: $15.00')).toBeVisible();
  await exact(page, 'Done').click();
  await expect(button(page, 'They owe you $45.00')).toBeVisible();
  await button(page, 'Save $60.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();

  await go(page, 'Home');
  const owed = button(page, /^They owe you/);
  await expect(owed).toContainText('$45.00');
  await owed.click();
  await button(page, 'Alex paid $15.00').click();
  await expect(button(page, /^Alex/)).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(button(page, 'Alex paid $15.00')).toBeVisible();

  // A part of it, and the rest still waits.
  await button(page, /^Sam Food/).click();
  await page.getByLabel('How much did they pay you?').fill('10');
  await expect(page.getByText('$20.00 will still be missing.')).toBeVisible();
  await button(page, 'They paid $10.00').click();
  await expect(button(page, 'Sam paid $20.00')).toBeVisible();
  await button(page, /^Sam Food/).click();
  await button(page, 'They won’t pay me').click();
  await expect(button(page, /^Sam/)).toHaveCount(0);

  // From the expense itself: who owes is offered, and the split can change.
  await go(page, 'Home');
  await expect(cards(page).getByRole('button')).toHaveText(['Food$50.00']);
  const dinner = recent(page).getByRole('button', { name: /they owe you \$15\.00/ });
  await dinner.click();
  await button(page, /^Someone paid me for this/).click();
  await choice(page, 'Alex $15.00').click();
  await button(page, 'Save $15.00').click();
  await expect(owed).toBeHidden();
  await expect(cards(page).getByRole('button')).toHaveText(['Food$35.00']);
  await recent(page)
    .getByRole('button', { name: /Paid back/ })
    .click();
  await button(page, /^Split it/).click();
  await page.getByRole('checkbox', { name: 'Sam' }).click();
  await page.getByRole('checkbox', { name: 'I pay a part too' }).click();
  await exact(page, 'Done').click();
  await expect(owed).toContainText('$35.00');
});

test('people who pay every month wait until the user confirms', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await go(page, 'Settings');
  await button(page, /^Who pays me every month/).click();
  await button(page, 'New person').click();
  await page.getByLabel('Who pays you?').fill('Alex');
  await page.getByLabel('How much every month?').fill('6');
  await exact(page, 'Save').click();
  const waiting = page.getByRole('region', { name: 'Haven’t paid you yet' });
  await expect(waiting.getByRole('button', { name: /^Alex/ }).first()).toContainText('$6.00');
  await go(page, 'Home');
  await expect(button(page, /^Haven’t paid you yet/)).toContainText('Alex');
  await button(page, /^Haven’t paid you yet/).click();

  // One tap, and Undo.
  await waiting.getByRole('button', { name: /^Alex paid/ }).click();
  await expect(waiting).toBeHidden();
  await button(page, 'Undo').click();
  await expect(waiting).toBeVisible();

  // Another amount, or a month without paying.
  await waiting.getByRole('button', { name: /^Alex.*6\.00/ }).click();
  await button(page, /^They don’t pay/).click();
  await expect(waiting).toBeHidden();
  await button(page, 'Undo').click();
  await waiting.getByRole('button', { name: /^Alex.*6\.00/ }).click();
  await page.getByLabel('How much did they pay you?').fill('5');
  await button(page, 'They paid $5.00').click();
  await expect(waiting).toBeHidden();
  await go(page, 'Accounts');
  await expect(button(page, /^Bank/)).toContainText('$105.00');

  // From Add, where the first payment is recorded too.
  await go(page, 'Add');
  await choice(page, 'Income').click();
  await type(page, '4');
  await choice(page, 'Paid by others').click();
  await page.getByLabel('Who paid you?').fill('Sam');
  await button(page, /^What is it for/).click();
  await choice(page, 'A category').click();
  await choice(page, 'Subscriptions').click();
  await button(page, 'Done').click();
  await page.getByRole('checkbox', { name: 'They pay me every month' }).click();
  await button(page, 'Save $4.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await go(page, 'Settings');
  await button(page, /^Who pays me every month/).click();
  const everyone = page.getByRole('region', { name: 'Everyone' });
  await expect(everyone.getByRole('button')).toHaveCount(2);
  await expect(waiting).toBeHidden();
  await everyone.getByRole('button', { name: /^Sam/ }).click();
  await button(page, 'They no longer pay me').click();
  await expect(everyone.getByRole('button')).toHaveCount(1);
});

test('budgets say what is left, and which category went over', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '1000');
  await go(page, 'Add');
  await type(page, '30');
  await choice(page, 'Food').click();
  await choice(page, 'Dinner').click();
  await button(page, 'Save $30.00').click();
  await go(page, 'Home');
  await button(page, 'See spending').click();

  // Without budgets it opens where the money went.
  await expect(choice(page, 'Categories')).toBeChecked();
  await expect(button(page, /^Food/)).toContainText('$30.00');
  await choice(page, 'Budgets').click();
  await button(page, 'Set budgets').click();
  await page.getByLabel('Food').fill('100');
  await page.getByLabel('Fun').fill('x');
  await expect(exact(page, 'Save')).toBeDisabled();
  await page.getByLabel('Fun').fill('50');
  await expect(page.getByText('Total each month: $150.00')).toBeVisible();
  await exact(page, 'Save').click();
  await expect(page.getByText('$30.00 of $150.00 in budgets')).toBeVisible();
  await expect(button(page, /^Food/)).toContainText('$70.00 left');

  await button(page, 'Edit budgets').click();
  await page.getByLabel('Food').fill('20');
  await exact(page, 'Save').click();
  await expect(button(page, /^Food/)).toContainText('$10.00 over');
  await button(page, 'Undo').click();
  await expect(button(page, /^Food/)).toContainText('$70.00 left');

  await go(page, 'Home');
  await expect(page.getByText('$120.00 left')).toBeVisible();
  await button(page, 'See spending').click();
  await button(page, /^Food/).click();
  await expect(page.getByText('$30.00 of $100.00')).toBeVisible();
  await expect(button(page, /^Dinner/)).toBeVisible();
});

test('money is set aside each month, and the rest of the income is without a plan', async ({
  page,
  email,
}) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '100');
  await addAccount(page, 'House', 'Savings', '0');
  await go(page, 'Add');
  await choice(page, 'Income').click();
  await type(page, '2000');
  await choice(page, 'Salary').click();
  await button(page, 'Save $2,000.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  // A goal with a date says what its account needs each month.
  await page.evaluate(async () => {
    const book = (await (await fetch('/api/book')).json()) as {
      today: string;
      accounts: { id: string; name: string }[];
    };
    await fetch('/api/goals', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        name: 'Down payment',
        target: '35050',
        accountId: book.accounts.find((a) => a.name === 'House')!.id,
        by: book.today.slice(0, 7),
      }),
    });
  });
  await page.goto('/spending?view=budgets');
  await button(page, 'Set budgets').click();
  const house = page.getByRole('textbox', { name: 'House' });
  await button(page, 'Your goals need: $350.50, House').click();
  await expect(house).toHaveValue('351');
  await house.fill('400');
  await page.getByLabel('Food').fill('500');
  await expect(
    page.getByText('Of $2,000.00 of income, $1,100.00 is left without a plan'),
  ).toBeVisible();
  await exact(page, 'Save').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const plan = page.getByRole('region', { name: 'Plan of this month' });
  await expect(plan).toContainText('$1,100.00');

  await go(page, 'Home');
  await expect(button(page, /^Still to set aside/)).toContainText('$400.00');
  await button(page, /^Still to set aside/).click();
  await button(page, /^House/).click();
  await button(page, 'Save $400.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await go(page, 'Home');
  await expect(button(page, /^Still to set aside/)).toBeHidden();
  await button(page, 'See spending').click();
  await choice(page, 'Budgets').click();
  await expect(button(page, /^House/)).toContainText('Done');
  await expect(plan).toContainText('$1,100.00');
  await choice(page, 'Year').click();
  const saved = page.getByRole('region', { name: 'What you really saved' });
  await expect(saved).toContainText('$400.00');
  await expect(saved).toContainText('$1,600.00');
});

test('the year shows each month, and one can be opened', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Bank', 'Bank', '1000');
  await go(page, 'Add');
  await choice(page, 'Income').click();
  await type(page, '200');
  await choice(page, 'Salary').click();
  await button(page, 'Save $200.00').click();
  await expect(button(page, 'Amount: $0')).toBeVisible();
  await type(page, '50');
  await choice(page, 'Home').click();
  await button(page, 'Save $50.00').click();
  await go(page, 'Home');
  await button(page, 'See spending').click();
  await choice(page, 'Year').click();
  await expect(page.getByText('Saved, 75%')).toBeVisible();
  await expect(page.getByRole('radio', { checked: true }).last()).toHaveAccessibleName(
    /: Spent \$50\.00, Received \$200\.00$/,
  );
  await button(page, /^See /).click();
  await expect(choice(page, 'Categories')).toBeChecked();
  await expect(button(page, /^Home/)).toContainText('$50.00');
});

test('the average of a category becomes its budget', async ({ page, email }) => {
  await signIn(page, email);
  await addAccount(page, 'Cash', 'Cash', '50');
  await go(page, 'Add');
  await type(page, '4');
  await exact(page, '.').click();
  await type(page, '5');
  await choice(page, 'Food').click();
  await button(page, 'Date: Today').click();
  await button(page, 'Previous month').click();
  await button(page, / 1$/).first().click();
  await button(page, 'Save $4.50').click();
  await go(page, 'Home');
  await button(page, 'See spending').click();
  await choice(page, 'Average').click();
  await expect(page.getByText('Spent: $4.50 a month')).toBeVisible();
  const food = button(page, /^Food/);
  await expect(food).toContainText('$4.50 a month');
  await expect(food).toContainText('$4.50 in total, in 1 of 1 months');

  // Opened and back, it is still the same view.
  await food.click();
  await expect(page.getByText(/^Average in \d{4}: \$4\.50 a month$/)).toBeVisible();
  await button(page, 'Back').click();
  await expect(choice(page, 'Average')).toBeChecked();

  await button(page, 'Set budgets').click();
  const typed = page.getByRole('textbox', { name: 'Food' });
  await button(page, 'Fill the empty ones with their average').click();
  await expect(typed).toHaveValue('5');
  await expect(button(page, 'Fill the empty ones with their average')).toBeHidden();
  await typed.fill('9');
  await button(page, 'Average: $4.50, Food').click();
  await expect(typed).toHaveValue('5');
  await exact(page, 'Save').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await choice(page, 'Budgets').click();
  await expect(food).toContainText('$5.00 left');
});

test('signing out closes the door', async ({ page, email }) => {
  await signIn(page, email);
  await go(page, 'Settings');
  await expect(page.getByText(email)).toBeVisible();
  await button(page, 'Sign out').click();
  await expect(page.getByLabel('Password')).toBeVisible();
  await page.goto('/home');
  await expect(page.getByLabel('Password')).toBeVisible();
});

test.describe('on a Spanish phone', () => {
  test.use({ locale: 'es-EC' });
  test('everything is in Spanish until another language is chosen', async ({ page, email }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await page.getByLabel('Correo').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await button(page, 'Entrar').click();
    // The longest words, on the narrowest phone.
    await page.setViewportSize({ width: 320, height: 568 });
    for (const name of ['Inicio', 'Agregar', 'Cuentas', 'Ajustes'])
      await expect(page.getByRole('navigation').getByRole('link', { name })).toBeInViewport({
        ratio: 1,
      });
    await go(page, 'Ajustes');
    await button(page, /^Categorías de gasto/).click();
    await expect(button(page, /^Comida/)).toBeVisible();
    await button(page, 'Volver').click();
    await button(page, /^Idioma/).click();
    await choice(page, 'English').click();
    await button(page, /^Spending categories/).click();
    await expect(button(page, /^Food/)).toBeVisible();
    await page.reload();
    await expect(button(page, /^Food/)).toBeVisible();
  });
});

for (const [width, height] of [
  [360, 600],
  [375, 667],
  [390, 780],
] as const) {
  test(`every key and Save fit on ${width}×${height}`, async ({ page, email }) => {
    await page.setViewportSize({ width, height });
    await signIn(page, email);
    await addAccount(page, 'Cash', 'Cash', '50');
    await go(page, 'Add');
    await type(page, '9');
    await choice(page, 'Food').click();
    const zero = (await exact(page, '0').boundingBox())!;
    const save = (await button(page, 'Save $9.00').boundingBox())!;
    expect(zero.y + zero.height).toBeLessThanOrEqual(save.y);
    await expect(button(page, 'Save $9.00')).toBeInViewport({ ratio: 1 });
    await addAccount(page, 'Savings with a long name', 'Savings', '1234567.89');
    await addAccount(page, 'Other', 'Savings', '1');
    const amount = page.getByText('$1,234,567.89', { exact: true });
    const { height: tall } = (await amount.boundingBox())!;
    expect(tall, 'a long balance stays on one line').toBeLessThan(24);
    await go(page, 'Add');
    await choice(page, 'Transfer').click();
    await type(page, '9');
    await button(page, 'Does it repeat? Once').click();
    await choice(page, 'Every 6 months').click();
    await exact(page, 'Done').click();
    await expect(button(page, 'Save $9.00, every 6 months')).toBeInViewport({ ratio: 1 });
    for (const screen of ['Home', 'Add', 'Accounts', 'Settings']) {
      await go(page, screen);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        screen,
      ).toBe(true);
    }
    for (const view of ['budgets', 'categories', 'year', 'average']) {
      await page.goto(`/spending?view=${view}`);
      await expect(page.getByRole('heading', { name: 'Spending' })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        view,
      ).toBe(true);
    }
  });
}
