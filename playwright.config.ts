/// <reference types="node" />
import { defineConfig, devices } from '@playwright/test';

const HOST = 'http://localhost:4173';

export default defineConfig({
	testDir: 'e2e',
	testMatch: '**/*.spec.ts',
	fullyParallel: true,
	retries: process.env['CI'] ? 1 : 0,
	reporter: process.env['CI'] ? 'github' : 'list',
	use: { baseURL: HOST, trace: 'retain-on-failure' },
	webServer: {
		command: 'node e2e/server.mjs',
		url: `${HOST}/host.html`,
		reuseExistingServer: !process.env['CI'],
		timeout: 15_000
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } }
	]
});
