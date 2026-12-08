import { test, expect } from '@playwright/test';
import { PASSWORD, FAKE_ADDRESS, blockMapTiles, nextWorkingDays, pickFirstFreeSlot } from '../support/e2e';

test("un nouveau client s'inscrit, ajoute un vélo et réserve une intervention", async ({ page }) => {
    await blockMapTiles(page);

    await page.goto('/signup');
    await page.getByLabel("Nom d'utilisateur").fill('Client Réservation');
    await page.getByLabel('Adresse e-mail').fill(`client-${Date.now()}@e2e.test`);
    await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Confirmer le mot de passe').fill(PASSWORD);
    await page.getByPlaceholder('Entrez votre adresse').fill('10 rue de la République');
    await page.getByRole('listitem').filter({ hasText: FAKE_ADDRESS }).click();
    await page.getByRole('button', { name: 'Créer mon compte' }).click();
    await expect(page).toHaveURL('/profil');

    await page.getByRole('link', { name: 'Mon Garage' }).first().click();
    await page.getByRole('button', { name: 'Ajouter un vélo' }).click();
    await page.getByPlaceholder('Marque').fill('Peugeot');
    await page.getByPlaceholder('Modèle').fill('Cityline');
    await page.getByRole('button', { name: 'Ajouter le vélo à mon garage' }).click();
    await expect(page.getByText('Peugeot Cityline').first()).toBeVisible();

    await page.getByRole('link', { name: 'Prendre rendez-vous' }).first().click();
    await page.getByRole('combobox').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.getByRole('button', { name: /€/ }).first().click();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await pickFirstFreeSlot(page, nextWorkingDays(8).slice(3));
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.getByRole('button', { name: 'Confirmer la réservation' }).click();

    await expect(page.getByRole('heading', { name: 'Réservation confirmée !' })).toBeVisible();
});