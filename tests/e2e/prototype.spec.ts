import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const prototype = new URL('../../design/prototype/index.html', import.meta.url).href;

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
  // The sample data depends on the date. On the 15th, Internet and Gym are recorded this month and Phone is not.
  await page.clock.setFixedTime(new Date('2026-10-15T12:00:00-05:00'));
  await page.goto(prototype);
});

const go = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('button', { name }).click();
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const months = (page: Page) => page.locator('[data-a=occ]');
const openRule = async (page: Page, name: string) => {
  await go(page, 'Recurring');
  await button(page, new RegExp(`^${name}`)).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
};

test.describe('quick entry', () => {
  test('an amount, a category and Save record an expense', async ({ page }) => {
    for (const key of ['6', '.', '5'])
      await page.getByRole('button', { name: key, exact: true }).click();
    await button(page, 'Food').click();
    await button(page, 'Save $6.50').click();
    await expect(page.getByRole('status')).toContainText('Saved $6.50');
    await go(page, 'Home');
    await expect(page.getByRole('main')).toContainText('$6.50');
  });

  test('one tap records a usual expense again', async ({ page }) => {
    await button(page, /^Coffee/).click();
    await go(page, 'Home');
    await expect(button(page, /^Coffee/)).toBeVisible();
  });

  test('a deleted record goes to the trash and can be restored', async ({ page }) => {
    await go(page, 'Home');
    await button(page, /^Bakery/).click();
    await button(page, 'Delete').click();
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    await button(page, 'Restore').click();
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeHidden();
    await expect(button(page, /^Bakery/)).toBeVisible();
  });

  test('Save and every key stay on screen on a small phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    // Save floats over the content, so being inside the screen is not enough.
    const uncovered = async () => {
      const zero = await page.getByRole('button', { name: '0', exact: true }).boundingBox();
      const save = await page.locator('[data-a=save]').boundingBox();
      expect(zero!.y + zero!.height).toBeLessThanOrEqual(save!.y);
      await expect(page.locator('[data-a=save]')).toBeInViewport({ ratio: 1 });
    };
    await uncovered();
    await page.getByRole('button', { name: '9', exact: true }).click();
    await uncovered();
    await button(page, 'Food').click();
    await uncovered();
  });

  test('the keypad makes room for the name, and the amount brings it back', async ({ page }) => {
    await page.getByRole('button', { name: '9', exact: true }).click();
    await page.getByLabel('Repeats').selectOption('Every year');
    await expect(page.getByLabel('Name')).toBeVisible();
    await expect(button(page, 'Delete digit')).toHaveCount(0);
    await button(page, 'Amount: $9').click();
    await expect(button(page, 'Delete digit')).toBeVisible();
  });
});

test.describe('recurring records', () => {
  test('carry an icon and open their payment; other records do not', async ({ page }) => {
    await go(page, 'Home');
    const recurring = page.locator('[data-a=open]', { hasText: 'Phone and internet, Visa, Oct 8' });
    await expect(recurring.getByRole('img', { name: 'Recurring' })).toBeVisible();
    const single = page.locator('.item', { hasText: 'Bakery' });
    await expect(single.getByRole('img')).toHaveCount(0);
    await recurring.click();
    await expect(page.getByRole('heading', { name: 'Internet' })).toBeVisible();
  });

  test('a deleted month stays visible, and restoring it brings everything back', async ({
    page,
  }) => {
    await openRule(page, 'Internet');
    const before = await months(page).allInnerTexts();
    const month = page.locator('[data-a=occ][data-v="5"]');
    await month.click();
    await button(page, 'Delete this month').click();
    await expect(month).toContainText('Skipped');
    await month.click();
    await button(page, 'Restore this month').click();
    await expect(months(page)).toHaveText(before, { useInnerText: true });
  });

  test('a new price from next month leaves the past alone, and Undo reverts it', async ({
    page,
  }) => {
    await openRule(page, 'Internet');
    const before = await months(page).allInnerTexts();
    const upcoming = months(page).filter({ hasText: 'Upcoming' });
    const count = await upcoming.count();
    expect(count).toBeGreaterThan(1);
    await upcoming.first().click();
    await page.getByLabel('Amount').fill('35');
    await button(page, 'Save changes').click();
    await expect(button(page, /^This and future ones/)).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Save changes').click();
    await expect(months(page).filter({ hasText: '$35.00' })).toHaveCount(count);
    await expect(upcoming.filter({ hasText: '$35.00' })).toHaveCount(count);
    await button(page, 'Undo').click();
    await expect(months(page)).toHaveText(before, { useInnerText: true });
  });

  test('changing all says how many past records it touches, and survives a reload', async ({
    page,
  }) => {
    await openRule(page, 'Internet');
    await page.locator('[data-a=occ][data-v="4"]').click();
    await page.getByLabel('Amount').fill('31');
    await button(page, 'Save changes').click();
    await button(page, /^All, including past ones.*Changes \d+ past records/s).click();
    await button(page, 'Save changes').click();
    const total = await months(page).count();
    await expect(months(page).filter({ hasText: '$31.00' })).toHaveCount(total);
    await page.reload();
    await expect(months(page).filter({ hasText: '$31.00' })).toHaveCount(total);
  });

  test('stopping keeps past records with their name, and it can start again', async ({ page }) => {
    await openRule(page, 'Gym');
    const upcoming = months(page).filter({ hasText: 'Upcoming' });
    const past = (await months(page).count()) - (await upcoming.count());
    await button(page, 'Stop this payment').click();
    await expect(upcoming).toHaveCount(0);
    await expect(months(page)).toHaveCount(past);
    await go(page, 'Home');
    await expect(page.locator('[data-a=open]', { hasText: 'Health, Visa, Sep 12' })).toContainText(
      'Gym',
    );
    await openRule(page, 'Gym');
    await button(page, 'Start again').click();
    await expect(upcoming).not.toHaveCount(0);
  });
});

test.describe('setting up', () => {
  const amount = async (page: Page, digits: string) => {
    for (const key of digits) await page.getByRole('button', { name: key, exact: true }).click();
  };

  test('a recurring payment is made while adding a record', async ({ page }) => {
    await amount(page, '450');
    await page.getByRole('button', { name: 'Home', exact: true }).first().click();
    await button(page, 'Rent').click();
    await page.getByLabel('Repeats').selectOption('Every month');
    await expect(page.getByText('Next: Nov 15')).toBeVisible();
    await button(page, 'Save $450.00, every month').click();
    await openRule(page, 'Rent');
    await expect(months(page).filter({ hasText: 'Upcoming' }).first()).toContainText('Nov 15');
    await expect(months(page).filter({ hasText: 'Rent, Visa' })).toHaveCount(1);
  });

  test('a payment that starts later records nothing today', async ({ page }) => {
    await go(page, 'Recurring');
    await button(page, 'New recurring payment').click();
    await amount(page, '20');
    await button(page, 'Fun').click();
    await page.getByLabel('Name').fill('Music');
    await page.getByLabel('First payment').fill('2026-11-01');
    await button(page, 'Save $20.00, every month').click();
    await openRule(page, 'Music');
    await expect(page.getByText('No records yet.')).toBeVisible();
    await expect(months(page).first()).toContainText('Nov 1');
  });

  test('a recurring income is not counted as something to pay', async ({ page }) => {
    await go(page, 'Home');
    const total = page.getByRole('heading', { name: /^Coming up/ });
    const before = await total.innerText();
    await button(page, /^Salary/).click();
    await button(page, 'Every month').click();
    await expect(page.locator('[data-a=open]', { hasText: 'Nov 1, Checking' })).toContainText(
      '+$2,100.00',
    );
    await expect(total).toHaveText(before);
  });

  test('a saved record becomes recurring in two taps, and Undo reverts it', async ({ page }) => {
    await go(page, 'Home');
    await button(page, /^Supermarket/).click();
    await button(page, 'Every week').click();
    await expect(page.getByRole('status')).toContainText('Next: Oct 21');
    const row = page.locator('.item', { hasText: 'Groceries, Visa' });
    await expect(row.getByRole('img', { name: 'Recurring' })).toBeVisible();
    await button(page, 'Undo').click();
    await expect(row.getByRole('img')).toHaveCount(0);
  });

  test('a new category and subcategory are chosen as soon as they are added', async ({ page }) => {
    await amount(page, '15');
    await button(page, 'New category').click();
    await page.getByLabel('Category name').fill('Pets');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Pets', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await button(page, 'New in Pets').click();
    await page.getByLabel('Category name').fill('Vet');
    await page.keyboard.press('Enter');
    await expect(button(page, 'Vet')).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Save $15.00').click();
    await go(page, 'Home');
    await expect(page.getByRole('main')).toContainText('Vet, Visa');
  });

  test('renaming and hiding a category keeps its records', async ({ page }) => {
    await go(page, 'Home');
    await button(page, 'Settings').click();
    await button(page, 'Health').click();
    await expect(page.getByRole('dialog')).toContainText('Used in 7 records');
    await page.getByLabel('Name').fill('Wellbeing');
    await button(page, 'Save changes').click();
    await button(page, 'Wellbeing').click();
    await button(page, 'Hide').click();
    await go(page, 'Home');
    await expect(page.locator('.item', { hasText: 'Pharmacy' })).toContainText('Wellbeing');
    await go(page, 'Add');
    await expect(button(page, 'Fun')).toBeVisible();
    await expect(button(page, 'Wellbeing')).toHaveCount(0);
  });

  test('a name already in use is refused', async ({ page }) => {
    await go(page, 'Home');
    await button(page, 'Settings').click();
    await button(page, 'Health').click();
    await page.getByLabel('Name').fill('fun');
    await button(page, 'Save changes').click();
    await expect(page.getByText('That name is already used')).toBeVisible();
  });
});

test.describe('in Spanish', () => {
  test.use({ locale: 'es-EC' });

  test('the app starts in the language of the phone', async ({ page }) => {
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(button(page, 'Escribe un monto')).toBeVisible();
    await go(page, 'Recurrentes');
    await expect(button(page, /^Gimnasio/)).toContainText('Siguiente el 12 nov');
  });

  test('switching to English keeps names the user wrote', async ({ page }) => {
    await button(page, 'Nueva categoría').click();
    await page.getByLabel('Nombre de la categoría').fill('Mascotas');
    await page.keyboard.press('Enter');
    await go(page, 'Inicio');
    await button(page, 'Ajustes').click();
    await button(page, 'English').click();
    await expect(page.getByRole('heading', { name: 'Spending categories' })).toBeVisible();
    await expect(button(page, 'Mascotas')).toBeVisible();
    await expect(button(page, 'Health')).toBeVisible();
  });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no screen scrolls sideways (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const screen of ['Home', 'Add', 'Recurring']) {
      await go(page, screen);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        screen,
      ).toBe(true);
    }
  });
}
