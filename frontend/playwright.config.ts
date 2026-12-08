import { defineConfig, devices } from '@playwright/test';

const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://hch_e2e:hch_e2e@localhost:55432/homecyclhome_e2e';
const API_PORT = 3100;
const FAKE_BAN_PORT = 3101;

export default defineConfig({
    testDir: './test/e2e',
    fullyParallel: true,
    retries: process.env.CI ? 2 : 0,
    reporter: 'html',
    use: {
        baseURL: 'http://localhost:4173',
        trace: 'on-first-retry',
        timezoneId: 'Europe/Paris',
        locale: 'fr-FR',
    },
    webServer: [
        {
            command: `node test/e2e/support/fake-ban.mjs ${FAKE_BAN_PORT}`,
            url: `http://localhost:${FAKE_BAN_PORT}/health`,
            reuseExistingServer: false,
        },
        {
            command: 'npm run migrate && npm run seed:e2e && npm start',
            cwd: '../backend',
            url: `http://localhost:${API_PORT}/api/v1/health`,
            reuseExistingServer: false,
            timeout: 120_000,
            env: {
                DATABASE_URL: E2E_DATABASE_URL,
                PORT: String(API_PORT),
                JWT_SECRET: 'secret-de-test-e2e-uniquement',
                BAN_API_URL: `http://localhost:${FAKE_BAN_PORT}`,
                FRONTEND_URL: 'http://localhost:4173',
                AUTH_RATE_LIMIT_MAX: '1000',
            },
        },
        {
            command: 'npm run preview',
            url: 'http://localhost:4173',
            reuseExistingServer: false,
            env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
        },
    ],
    projects: [
        { name: 'chromium', testIgnore: /full-stack\//, use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', testIgnore: /full-stack\//, use: { ...devices['Desktop Firefox'] } },
        { name: 'webkit', testIgnore: /full-stack\//, use: { ...devices['Desktop Safari'] } },
        { name: 'full-stack', testMatch: /full-stack\/.*\.spec\.ts/, retries: 0, use: { ...devices['Desktop Chrome'] } },
    ],
});