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

  test('Repeat records a usual expense with one tap', async ({ page }) => {
    await button(page, /^Coffee/).click();
    await go(page, 'Home');
    await expect(button(page, 'Delete Coffee')).toBeVisible();
  });

  test('a deleted record goes to the trash and can be restored', async ({ page }) => {
    await go(page, 'Home');
    await button(page, 'Delete Bakery').click();
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    await button(page, 'Restore').click();
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeHidden();
    await expect(button(page, 'Delete Bakery')).toBeVisible();
  });

  test('Save stays on screen on a small phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    await expect(button(page, 'Type an amount')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: '0', exact: true })).toBeInViewport({ ratio: 1 });
  });
});

test.describe('recurring records', () => {
  test('carry an icon and open their payment; other records do not', async ({ page }) => {
    await go(page, 'Home');
    const recurring = page.locator('[data-a=open]', { hasText: 'Home, Visa, Oct 8' });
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
