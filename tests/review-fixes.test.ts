// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHelpCenter } from '../src/client.js';
import { LOADER_SCRIPT_ID } from '../src/constants.js';
import { HelpCenterError, isHelpCenterError } from '../src/errors.js';
import { ScriptLoader } from '../src/loader.js';
import type { HelpCenterClient } from '../src/types.js';
import {
	LOADER_URL,
	installFakeLoader,
	makeMount,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

const base = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };
const win = window as unknown as Record<string, unknown>;

describe('instance.options never carries credential strings', () => {
	let fake: FakeLoader;
	let client: HelpCenterClient;
	beforeEach(() => {
		resetDom();
		fake = installFakeLoader();
		client = createHelpCenter({ loaderUrl: LOADER_URL });
	});
	afterEach(() => {
		client.destroyAll();
		fake.uninstall();
	});

	it('omits string token and refreshToken but keeps functions', async () => {
		const fn = () => 'from-fn';
		const instance = await client.render({
			...base,
			mount: makeMount(),
			token: 'SECRET-TOKEN',
			refreshToken: 'SECRET-REFRESH',
			onRefreshToken: fn
		});
		expect(instance.options).not.toHaveProperty('token');
		expect(instance.options).not.toHaveProperty('refreshToken');
		expect(instance.options.onRefreshToken).toBe(fn);
		expect(JSON.stringify(instance.options)).not.toContain('SECRET');
		const withFn = await client.render({ ...base, mount: makeMount('b'), token: fn });
		expect(withFn.options.token).toBe(fn);
	});
});

describe('createHelpCenter validates loader config', () => {
	it.each([
		['timeoutMs', { timeoutMs: Number.NaN }],
		['timeoutMs', { timeoutMs: 0 }],
		['retries', { retries: Number.NaN }],
		['retries', { retries: Number.POSITIVE_INFINITY }],
		['retries', { retries: 1.5 }],
		['retries', { retries: -1 }],
		['retryDelayMs', { retryDelayMs: -5 }],
		['nonce', { nonce: 42 as unknown as string }]
	])('rejects a bad loader.%s with INVALID_CONFIG', (key, loader) => {
		expect(() => createHelpCenter({ loaderUrl: LOADER_URL, loader })).toThrow(
			expect.objectContaining({ code: 'INVALID_CONFIG', message: expect.stringContaining(key) })
		);
	});

	it('accepts zero retries and zero delay', () => {
		expect(() =>
			createHelpCenter({
				loaderUrl: LOADER_URL,
				loader: { retries: 0, retryDelayMs: 0, timeoutMs: 1 }
			})
		).not.toThrow();
	});
});

describe('destroyAll cancels renders waiting for the loader', () => {
	let fake: FakeLoader;
	beforeEach(() => {
		vi.useFakeTimers();
		resetDom();
	});
	afterEach(() => {
		fake.uninstall();
		vi.useRealTimers();
	});

	it('render → destroyAll → render in one container: first rejects, second mounts once', async () => {
		fake = installFakeLoader();
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		const mount = makeMount();
		const first = client.render({ ...base, mount });
		client.destroyAll();
		const second = client.render({ ...base, mount });
		await expect(first).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
		const instance = await second;
		expect(instance.state).toBe('mounted');
		expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		expect(client.instances).toHaveLength(1);
		expect(fake.calls.filter((c) => c[0] === 'render')).toHaveLength(1);
		client.destroyAll();
	});

	it('also cancels a replace render waiting for a container another render holds', async () => {
		fake = installFakeLoader();
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		const mount = makeMount();
		const first = client.render({ ...base, mount });
		const second = client.render({ ...base, treeId: 'two', mount, onExisting: 'replace' });
		client.destroyAll();
		await expect(first).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
		await expect(second).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
		expect(client.instances).toHaveLength(0);
		expect(mount.querySelectorAll('iframe')).toHaveLength(0);
		expect(fake.calls.filter((c) => c[0] === 'render')).toHaveLength(0);
	});

	it('a cancelled render leaves no instance, iframe or listener behind', async () => {
		fake = installFakeLoader();
		const removeSpy = vi.spyOn(window, 'removeEventListener');
		const addSpy = vi.spyOn(window, 'addEventListener');
		const client = createHelpCenter({ loaderUrl: LOADER_URL });
		const mount = makeMount();
		const pending = client.render({ ...base, mount });
		client.destroyAll();
		await expect(pending).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
		expect(client.instances).toHaveLength(0);
		expect(mount.querySelectorAll('iframe')).toHaveLength(0);
		expect(addSpy.mock.calls.filter((c) => c[0] === 'message')).toHaveLength(0);
		expect(removeSpy.mock.calls.filter((c) => c[0] === 'message')).toHaveLength(0);
	});
});

describe('loader does not inject twice when a slow attempt executes late', () => {
	let fake: FakeLoader;
	beforeEach(() => {
		vi.useFakeTimers();
		resetDom();
		delete win.HelpCenter;
	});
	afterEach(() => {
		fake.uninstall();
		vi.useRealTimers();
	});

	it('detects the late execution during the retry delay and succeeds without a second tag', async () => {
		fake = installFakeLoader({ hang: true });
		const loader = new ScriptLoader({
			loaderUrl: LOADER_URL,
			timeoutMs: 100,
			retries: 2,
			retryDelayMs: 50,
			nonce: undefined,
			debug: () => undefined
		});
		const p = loader.load();
		await vi.advanceTimersByTimeAsync(100); // first attempt times out, tag removed
		expect(fake.scripts).toHaveLength(1);
		win.HelpCenter = () => undefined; // the removed tag's fetch finished and it executed
		await vi.advanceTimersByTimeAsync(50); // retry delay elapses
		await p;
		expect(loader.state).toBe('loaded');
		expect(fake.scripts).toHaveLength(1);
		expect(document.querySelectorAll('script')).toHaveLength(0);
	});

	it('explains a timed-out existing tag with a hint about the tag, not the network', async () => {
		fake = installFakeLoader({ hang: true });
		const existing = document.createElement('script');
		existing.id = LOADER_SCRIPT_ID;
		existing.src = LOADER_URL;
		document.head.appendChild(existing);
		const loader = new ScriptLoader({
			loaderUrl: LOADER_URL,
			timeoutMs: 100,
			retries: 0,
			retryDelayMs: 1,
			nonce: undefined,
			debug: () => undefined
		});
		const assertion = expect(loader.load()).rejects.toMatchObject({
			code: 'LOADER_TIMEOUT',
			message: expect.stringContaining('existing'),
			hint: expect.stringContaining('attached')
		});
		await vi.advanceTimersByTimeAsync(100);
		await assertion;
	});
});

describe('isHelpCenterError across package copies', () => {
	it('recognises a structurally identical error from another copy', () => {
		const foreign = Object.assign(new Error('x'), {
			name: 'HelpCenterError',
			code: 'RENDER_FAILED'
		});
		expect(foreign instanceof HelpCenterError).toBe(false);
		expect(isHelpCenterError(foreign)).toBe(true);
		expect(isHelpCenterError(foreign, 'RENDER_FAILED')).toBe(true);
		expect(isHelpCenterError(foreign, 'READY_TIMEOUT')).toBe(false);
		expect(isHelpCenterError({ name: 'HelpCenterError' })).toBe(false);
		expect(isHelpCenterError(null)).toBe(false);
		expect(isHelpCenterError('HelpCenterError')).toBe(false);
	});
});
