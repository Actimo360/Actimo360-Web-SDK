// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHelpCenter } from '../src/client.js';
import { LOADER_SCRIPT_ID } from '../src/constants.js';
import { wrapCredential } from '../src/credentials.js';
import { Emitter } from '../src/emitter.js';
import { HELP_CENTER_ERROR_CODES, type HelpCenterErrorCode } from '../src/errors.js';
import type { InstanceEvents } from '../src/types.js';
import {
	LOADER_URL,
	installFakeLoader,
	makeMount,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

const base = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };

/**
 * One scenario per error code. If a code is added to HELP_CENTER_ERROR_CODES without a
 * scenario here, the final test fails.
 */
describe('every error code has a reproducible scenario', () => {
	let fake: FakeLoader | null = null;
	const produced = new Set<HelpCenterErrorCode>();

	async function capture(run: () => unknown): Promise<HelpCenterErrorCode> {
		try {
			await run();
		} catch (error) {
			const code = (error as { code: HelpCenterErrorCode }).code;
			produced.add(code);
			return code;
		}
		throw new Error('expected a rejection');
	}

	beforeEach(() => {
		vi.useFakeTimers();
		resetDom();
	});
	afterEach(() => {
		fake?.uninstall();
		fake = null;
		vi.useRealTimers();
	});

	it('SSR_UNAVAILABLE', async () => {
		const env = globalThis as Record<string, unknown>;
		const saved = env.document;
		delete env.document;
		try {
			expect(await capture(() => createHelpCenter({ loaderUrl: LOADER_URL }).load())).toBe(
				'SSR_UNAVAILABLE'
			);
		} finally {
			env.document = saved;
		}
	});

	it('INVALID_CONFIG', async () => {
		expect(await capture(() => createHelpCenter({ loaderUrl: '' }))).toBe('INVALID_CONFIG');
		expect(await capture(() => createHelpCenter({ loaderUrl: 'relative.js' }).load())).toBe(
			'INVALID_CONFIG'
		);
	});

	it('INVALID_OPTIONS', async () => {
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		expect(await capture(() => client.render({ ...base, mount: 5 as unknown as string }))).toBe(
			'INVALID_OPTIONS'
		);
	});

	it('MOUNT_NOT_FOUND', async () => {
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		expect(await capture(() => client.render({ ...base, mount: '#missing' }))).toBe(
			'MOUNT_NOT_FOUND'
		);
	});

	it('ALREADY_MOUNTED', async () => {
		fake = installFakeLoader();
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		const mount = makeMount();
		await client.render({ ...base, mount });
		expect(await capture(() => client.render({ ...base, mount }))).toBe('ALREADY_MOUNTED');
		client.destroyAll();
	});

	it('LOADER_LOAD_FAILED', async () => {
		fake = installFakeLoader({ failFirst: 1 });
		const client = createHelpCenter({ loaderUrl: LOADER_URL, loader: { retries: 0 } });
		expect(await capture(() => client.load())).toBe('LOADER_LOAD_FAILED');
	});

	it('LOADER_TIMEOUT', async () => {
		fake = installFakeLoader({ hang: true });
		const client = createHelpCenter({
			loaderUrl: LOADER_URL,
			loader: { retries: 0, timeoutMs: 10 }
		});
		const pending = capture(() => client.load());
		await vi.advanceTimersByTimeAsync(10);
		expect(await pending).toBe('LOADER_TIMEOUT');
	});

	it('LOADER_CONFLICT', async () => {
		const other = document.createElement('script');
		other.id = LOADER_SCRIPT_ID;
		other.src = 'https://elsewhere.test/loader.js';
		document.head.appendChild(other);
		expect(await capture(() => createHelpCenter({ loaderUrl: LOADER_URL }).load())).toBe(
			'LOADER_CONFLICT'
		);
	});

	it('LOADER_INCOMPATIBLE', async () => {
		fake = installFakeLoader({ skipGlobal: true });
		expect(await capture(() => createHelpCenter({ loaderUrl: LOADER_URL }).load())).toBe(
			'LOADER_INCOMPATIBLE'
		);
	});

	it('RENDER_FAILED', async () => {
		fake = installFakeLoader({ skipIframe: true });
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		expect(await capture(() => client.render({ ...base, mount: makeMount() }))).toBe(
			'RENDER_FAILED'
		);
	});

	it('READY_TIMEOUT', async () => {
		fake = installFakeLoader();
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		const instance = await client.render({ ...base, mount: makeMount(), readyTimeoutMs: 5 });
		const pending = capture(() => instance.waitForReady());
		await vi.advanceTimersByTimeAsync(5);
		expect(await pending).toBe('READY_TIMEOUT');
		instance.destroy();
	});

	it('INSTANCE_DESTROYED', async () => {
		fake = installFakeLoader();
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		const instance = await client.render({ ...base, mount: makeMount() });
		instance.destroy();
		expect(await capture(() => instance.reload())).toBe('INSTANCE_DESTROYED');
	});

	it('CREDENTIAL_TIMEOUT', async () => {
		const emitter = new Emitter<InstanceEvents>(() => undefined);
		const wrapped = wrapCredential('token', () => new Promise<string>(() => undefined), 5, emitter);
		const pending = capture(() => wrapped?.());
		await vi.advanceTimersByTimeAsync(5);
		expect(await pending).toBe('CREDENTIAL_TIMEOUT');
	});

	it('covers the whole code list', () => {
		expect([...produced].sort()).toEqual([...HELP_CENTER_ERROR_CODES].sort());
	});
});
