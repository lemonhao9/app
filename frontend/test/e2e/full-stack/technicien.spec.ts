import { test, expect } from '@playwright/test';
import { ACCOUNTS, blockMapTiles, login } from '../support/e2e';

test("le technicien démarre puis termine l'intervention du jour", async ({ page }) => {
    await blockMapTiles(page);
    await login(page, ACCOUNTS.technician);
    await expect(page).toHaveURL('/technician/agenda');

    await page.getByRole('link').filter({ hasText: 'Seed Agenda' }).click();
    await page.getByRole('button', { name: "Je commence l'intervention" }).click();
    await expect(page.getByText('En cours', { exact: true })).toBeVisible();

    await page.getByLabel('Prix total (€)').fill('42.50');
    await page.getByLabel('Réglé').check();
    await page.getByRole('button', { name: 'Marquer terminée' }).click();

    await expect(page.getByText('Terminée', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: "Annuler l'intervention" })).toBeHidden();
});