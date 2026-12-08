import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'E2e-motdepasse-1';

export const ACCOUNTS = {
    admin: 'admin@e2e.test',
    technician: 'technicien@e2e.test',
    clientToDeactivate: 'client.desactiver@e2e.test',
};

export const FAKE_ADDRESS = '10 Rue de la République 69002 Lyon';

const WORKING_WEEKDAYS = [1, 2, 3, 4, 5, 6];

function todayInParis(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

function addDays(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

export function nextWorkingDays(count: number): string[] {
    const days: string[] = [];
    let day = todayInParis();
    while (days.length < count) {
        day = addDays(day, 1);
        if (WORKING_WEEKDAYS.includes(new Date(`${day}T12:00:00Z`).getUTCDay())) days.push(day);
    }
    return days;
}

export function formatFrenchDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
}

export async function blockMapTiles(page: Page) {
    await page.route('**/tile.openstreetmap.org/**', route => route.abort());
}

export async function login(page: Page, email: string) {
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).not.toHaveURL(/\/login$/);
}

export async function pickFirstFreeSlot(page: Page, days: string[]) {
    const dateInput = page.locator('input[type="date"]');
    for (const day of days) {
        await dateInput.fill(day);
        const freeSlot = page.getByRole('button', { name: /^\d{2}:\d{2}$/ }).and(page.locator(':enabled')).first();
        const noSlot = page.getByText(/Aucun créneau/);
        await expect(freeSlot.or(noSlot)).toBeVisible();
        if (await freeSlot.isVisible()) {
            const time = await freeSlot.innerText();
            await freeSlot.click();
            return { day, time };
        }
    }
    throw new Error(`Aucun créneau libre du ${days[0]} au ${days.at(-1)}`);
}