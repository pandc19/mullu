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

test.describe('setting up', () => {
  const amount = async (page: Page, digits: string) => {
    for (const key of digits) await page.getByRole('button', { name: key, exact: true }).click();
  };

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
