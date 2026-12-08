import { test, expect } from '@playwright/test';
import { ACCOUNTS, login } from '../support/e2e';

test("un client désactivé par l'administrateur est déconnecté à son action suivante", async ({ page, browser }) => {
    const clientContext = await browser.newContext();
    const clientPage = await clientContext.newPage();
    await login(clientPage, ACCOUNTS.clientToDeactivate);
    await expect(clientPage).toHaveURL('/profil');

    await login(page, ACCOUNTS.admin);
    await page.getByRole('link', { name: 'Utilisateurs' }).first().click();
    await page.getByPlaceholder('Nom ou e-mail').fill('client.desactiver');
    const row = page.getByRole('row').filter({ hasText: ACCOUNTS.clientToDeactivate });
    page.once('dialog', dialog => dialog.accept());
    await row.getByRole('button', { name: 'Désactiver' }).click();
    await expect(row.getByText('Désactivé', { exact: true })).toBeVisible();

    await clientPage.getByRole('link', { name: 'Mon Garage' }).first().click();
    await expect(clientPage).toHaveURL('/login');
    await expect(clientPage.getByText('Votre session a expiré : veuillez vous reconnecter.')).toBeVisible();

    await clientContext.close();
});