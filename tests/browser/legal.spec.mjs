import { test, expect } from '@playwright/test';

const noOverflow = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

test('cookie popup and footer cookie settings button are disabled', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.cookie-dialog')).toHaveCount(0);
  await expect(page.locator('[data-cookie-open]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ustawienia cookies' })).toHaveCount(0);
});

test('footer legal links and form privacy links work across pages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  const legalNav = page.getByRole('navigation', { name: 'Informacje prawne', exact: true });
  await expect(legalNav.getByRole('link', { name: 'Polityka prywatności', exact: true })).toHaveAttribute('href', '/polityka-prywatnosci/');
  await expect(legalNav.getByRole('link', { name: 'Polityka cookies', exact: true })).toHaveAttribute('href', '/polityka-cookies/');
  await expect(legalNav.getByRole('link', { name: 'Regulamin', exact: true })).toHaveAttribute('href', '/regulamin/');

  await legalNav.getByRole('link', { name: 'Polityka prywatności', exact: true }).click();
  await expect(page).toHaveURL(/\/polityka-prywatnosci\/$/);
  await expect(page.locator('h1')).toHaveText('Polityka prywatności');

  for (const formRoute of ['/serwis/', '/kontakt/']) {
    await page.goto(formRoute);
    const privacyLink = page.locator('label.privacy a');
    await expect(privacyLink).toHaveAttribute('href', '/polityka-prywatnosci/');
    await expect(privacyLink).toContainText('Polityce prywatności');
  }
});

test('legal pages render cleanly without overflow across responsive viewports', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const routes = [
    { path: '/polityka-prywatnosci/', heading: 'Polityka prywatności' },
    { path: '/polityka-cookies/', heading: 'Polityka cookies' },
    { path: '/regulamin/', heading: 'Regulamin' },
  ];

  for (const route of routes) {
    for (const width of [320, 390, 834, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route.path);
      await expect(page.locator('h1')).toHaveText(route.heading);
      await expect(page.locator('.cookie-dialog')).toHaveCount(0);
      await expect(page.locator('.legal-notice')).toHaveCount(0);
      await expect(page.locator('main')).toContainText('RPV SPÓŁKA Z OGRANICZONĄ ODPOWIEDZIALNOŚCIĄ');
      await expect(page.locator('main')).toContainText('7681844003');
      await expect(page.locator('main')).not.toContainText('UZUPEŁNIJ');
      await noOverflow(page);
    }
  }

  expect(errors).toEqual([]);
});
