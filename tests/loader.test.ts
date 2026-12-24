// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOADER_SCRIPT_ID } from '../src/constants.js';
import { ScriptLoader, parseLoaderUrl } from '../src/loader.js';
import {
	CRM_ORIGIN,
	LOADER_URL,
	installFakeLoader,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

function makeLoader(overrides: Partial<ConstructorParameters<typeof ScriptLoader>[0]> = {}) {
	return new ScriptLoader({
		loaderUrl: LOADER_URL,
		timeoutMs: 1000,
		retries: 2,
		retryDelayMs: 100,
		nonce: undefined,
		debug: () => undefined,
		...overrides
	});
}

describe('parseLoaderUrl', () => {
	it('rejects relative and non-http URLs with INVALID_CONFIG', () => {
		expect(() => parseLoaderUrl('/loader.js')).toThrow(
			expect.objectContaining({ code: 'INVALID_CONFIG' })
		);
		expect(() => parseLoaderUrl('ftp://x/loader.js')).toThrow(
			expect.objectContaining({ code: 'INVALID_CONFIG' })
		);
		expect(parseLoaderUrl(LOADER_URL).origin).toBe(CRM_ORIGIN);
	});
});

describe('ScriptLoader', () => {
	let fake: FakeLoader | null = null;

	beforeEach(() => {
		vi.useFakeTimers();
		resetDom();
	});
	afterEach(() => {
		fake?.uninstall();
		fake = null;
		vi.useRealTimers();
	});

	it('injects one script with the loader id, src and nonce, then reports loaded', async () => {
		fake = installFakeLoader();
		const loader = makeLoader({ nonce: 'n0nce' });
		expect(loader.state).toBe('idle');
		const p = loader.load();
		expect(loader.state).toBe('loading');
		await p;
		expect(loader.state).toBe('loaded');
		const script = document.getElementById(LOADER_SCRIPT_ID) as HTMLScriptElement;
		expect(script.src).toBe(LOADER_URL);
		expect(script.getAttribute('nonce')).toBe('n0nce');
		expect(script.async).toBe(true);
		expect(fake.scripts).toHaveLength(1);
	});

	it('shares one in-flight load across concurrent and later calls', async () => {
		fake = installFakeLoader();
		const loader = makeLoader();
		const a = loader.load();
		const b = loader.load();
		expect(a).toBe(b);
		await a;
		await loader.load();
		expect(fake.scripts).toHaveLength(1);
	});

	it('retries with exponential backoff after a script error, then succeeds', async () => {
		fake = installFakeLoader({ failFirst: 2 });
		const loader = makeLoader();
		const p = loader.load();
		await vi.advanceTimersByTimeAsync(0);
		expect(fake.scripts).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(100);
		expect(fake.scripts).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(200);
		expect(fake.scripts).toHaveLength(3);
		await p;
		expect(loader.state).toBe('loaded');
		expect(document.querySelectorAll(`#${LOADER_SCRIPT_ID}`)).toHaveLength(1);
	});

	it('gives up with LOADER_LOAD_FAILED after the configured retries and allows a fresh attempt', async () => {
		fake = installFakeLoader({ failFirst: 3 });
		const loader = makeLoader();
		const p = loader.load();
		const assertion = expect(p).rejects.toMatchObject({
			code: 'LOADER_LOAD_FAILED',
			message: expect.stringContaining('3 attempt')
		});
		await vi.advanceTimersByTimeAsync(1000);
		await assertion;
		expect(loader.state).toBe('failed');
		expect(document.getElementById(LOADER_SCRIPT_ID)).toBeNull();

		// The fourth script succeeds: a new load() starts over instead of returning the failure.
		await loader.load();
		expect(loader.state).toBe('loaded');
		expect(fake.scripts).toHaveLength(4);
	});

	it('times out a hanging script with LOADER_TIMEOUT', async () => {
		fake = installFakeLoader({ hang: true });
		const loader = makeLoader({ retries: 0 });
		const assertion = expect(loader.load()).rejects.toMatchObject({ code: 'LOADER_TIMEOUT' });
		await vi.advanceTimersByTimeAsync(1000);
		await assertion;
	});

	it('reports LOADER_INCOMPATIBLE without retrying when the script does not define the global', async () => {
		fake = installFakeLoader({ skipGlobal: true });
		const loader = makeLoader();
		await expect(loader.load()).rejects.toMatchObject({ code: 'LOADER_INCOMPATIBLE' });
		expect(fake.scripts).toHaveLength(1);
	});

	it('attaches to an existing tag from the same origin without injecting a second one', async () => {
		fake = installFakeLoader();
		const existing = document.createElement('script');
		existing.id = LOADER_SCRIPT_ID;
		existing.src = LOADER_URL;
		document.head.appendChild(existing);
		await vi.advanceTimersByTimeAsync(0); // fake loader fires load on it
		const loader = makeLoader();
		await loader.load();
		expect(document.querySelectorAll('script')).toHaveLength(1);
	});

	it('waits for an existing tag that has not executed yet', async () => {
		fake = installFakeLoader({ hang: true });
		const existing = document.createElement('script');
		existing.id = LOADER_SCRIPT_ID;
		existing.src = LOADER_URL;
		document.head.appendChild(existing);
		const loader = makeLoader();
		const p = loader.load();
		await vi.advanceTimersByTimeAsync(10);
		expect(loader.state).toBe('loading');
		(window as unknown as Record<string, unknown>).HelpCenter = () => undefined;
		existing.dispatchEvent(new Event('load'));
		await p;
		expect(loader.state).toBe('loaded');
	});

	it('rejects with LOADER_CONFLICT when the existing tag points elsewhere', async () => {
		const existing = document.createElement('script');
		existing.id = LOADER_SCRIPT_ID;
		existing.src = 'https://other.example.test/loader.js';
		document.head.appendChild(existing);
		await expect(makeLoader().load()).rejects.toMatchObject({ code: 'LOADER_CONFLICT' });
	});

	it('rejects with INVALID_CONFIG for a relative loader URL', async () => {
		await expect(makeLoader({ loaderUrl: 'loader.js' }).load()).rejects.toMatchObject({
			code: 'INVALID_CONFIG'
		});
	});
});
