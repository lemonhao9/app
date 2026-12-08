import { test, expect } from '@playwright/test';
import { ACCOUNTS, blockMapTiles, formatFrenchDate, login, nextWorkingDays, pickFirstFreeSlot } from '../support/e2e';

test("l'administrateur réassigne une intervention sur un autre jour", async ({ page }) => {
    await blockMapTiles(page);
    await login(page, ACCOUNTS.admin);
    await expect(page).toHaveURL('/admin/interventions');

    await page.getByRole('link').filter({ hasText: 'Client Réassignation' }).click();
    await page.getByRole('button', { name: 'Réassigner le créneau' }).click();
    const { day, time } = await pickFirstFreeSlot(page, nextWorkingDays(3).slice(2));

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Intervention du ${formatFrenchDate(day)}`);
    await expect(page.getByText(`De ${time}`)).toBeVisible();
});