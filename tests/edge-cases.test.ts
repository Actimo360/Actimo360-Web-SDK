// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHelpCenter } from '../src/client.js';
import { LOADER_SCRIPT_ID } from '../src/constants.js';
import { wrapCredential } from '../src/credentials.js';
import { Emitter } from '../src/emitter.js';
import { ScriptLoader } from '../src/loader.js';
import { freezeOptions, resolveRenderOptions } from '../src/options.js';
import type { HelpCenterClient, InstanceEvents } from '../src/types.js';
import {
	LOADER_URL,
	installFakeLoader,
	makeMount,
	postFromEmbed,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

const base = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };
const win = window as unknown as Record<string, unknown>;

describe('client edge cases', () => {
	let fake: FakeLoader;
	let client: HelpCenterClient;
	let mount: HTMLElement;

	beforeEach(() => {
		vi.useFakeTimers();
		resetDom();
		fake = installFakeLoader();
		client = createHelpCenter({ loaderUrl: LOADER_URL });
		mount = makeMount();
	});
	afterEach(() => {
		client.destroyAll();
		fake.uninstall();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('rejects with LOADER_INCOMPATIBLE when the global disappears after load', async () => {
		await client.load();
		delete win.HelpCenter;
		await expect(client.render({ ...base, mount })).rejects.toMatchObject({
			code: 'LOADER_INCOMPATIBLE'
		});
	});

	it('rejects an invalid CSS selector with INVALID_OPTIONS and a cause', async () => {
		await expect(client.render({ ...base, mount: '#[bad' })).rejects.toMatchObject({
			code: 'INVALID_OPTIONS',
			cause: expect.anything()
		});
	});

	it('treats an unparsable iframe src as a missing instance id', async () => {
		await client.load();
		win.HelpCenter = (_method: string, opts: { mount: Element }) => {
			const iframe = document.createElement('iframe');
			iframe.setAttribute('src', 'http://[');
			opts.mount.appendChild(iframe);
		};
		await expect(client.render({ ...base, mount })).rejects.toMatchObject({
			code: 'LOADER_INCOMPATIBLE'
		});
		expect(mount.querySelectorAll('iframe')).toHaveLength(0);
	});

	it('isolates a throwing event handler and reports it with console.error even without debug', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const instance = await client.render({ ...base, mount });
		const after = vi.fn();
		instance.on('ready', () => {
			throw new Error('handler failed');
		});
		instance.on('ready', after);
		postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY', instanceId: instance.id });
		expect(after).toHaveBeenCalledTimes(1);
		expect(instance.state).toBe('ready');
		expect(error).toHaveBeenCalledWith(
			'[Actimo360]',
			expect.stringContaining('handler for "ready" threw'),
			expect.any(Error)
		);
	});

	it('ignores messages whose data is not an object or lacks string fields', async () => {
		const instance = await client.render({ ...base, mount });
		const message = vi.fn();
		instance.on('message', message);
		postFromEmbed(instance.iframe, 'plain string' as unknown as Record<string, unknown>);
		postFromEmbed(instance.iframe, { type: 42, instanceId: instance.id });
		postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY' });
		expect(message).not.toHaveBeenCalled();
		expect(instance.state).toBe('mounted');
	});

	it('once() fires a single time and returns an unsubscribe', async () => {
		const instance = await client.render({ ...base, mount });
		const handler = vi.fn();
		const off = instance.once('message', handler);
		postFromEmbed(instance.iframe, { type: 'X', instanceId: instance.id });
		postFromEmbed(instance.iframe, { type: 'Y', instanceId: instance.id });
		expect(handler).toHaveBeenCalledTimes(1);
		expect(typeof off).toBe('function');
	});

	it('waitForReady rejects immediately on a destroyed instance', async () => {
		const instance = await client.render({ ...base, mount });
		instance.destroy();
		await expect(instance.waitForReady()).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
	});

	it('still cleans up when the loader destroy throws', async () => {
		const instance = await client.render({ ...base, mount });
		win.HelpCenter = () => {
			throw new Error('destroy exploded');
		};
		expect(() => {
			instance.destroy();
		}).not.toThrow();
		expect(instance.state).toBe('destroyed');
		expect(mount.querySelectorAll('iframe')).toHaveLength(0);
		expect(client.instances).toHaveLength(0);
	});

	it('reload is a no-op on the src when the iframe has none', async () => {
		const instance = await client.render({ ...base, mount });
		instance.iframe.removeAttribute('src');
		await expect(instance.reload()).resolves.toBeUndefined();
		expect(instance.iframe.hasAttribute('src')).toBe(false);
	});

	it('replace waits for a pending render in the same container, then replaces it', async () => {
		const first = client.render({ ...base, mount });
		const second = client.render({ ...base, mount, treeId: 'two', onExisting: 'replace' });
		const a = await first;
		const b = await second;
		expect(a.state).toBe('destroyed');
		expect(b.state).toBe('mounted');
		expect(mount.querySelectorAll('iframe')).toHaveLength(1);
	});

	it('replace proceeds when the pending render it waited on failed', async () => {
		const first = client.render({ ...base, mount: '#help', treeId: '' }).catch(() => 'failed');
		const second = client.render({ ...base, mount, onExisting: 'replace' });
		expect(await first).toBe('failed');
		expect((await second).state).toBe('mounted');
	});

	it('passes client defaults for timeouts into the instance', async () => {
		const configured = createHelpCenter({
			loaderUrl: LOADER_URL,
			defaults: { readyTimeoutMs: 250 }
		});
		const instance = await configured.render({ ...base, mount });
		expect(instance.options.readyTimeoutMs).toBe(250);
		await vi.advanceTimersByTimeAsync(250);
		expect(instance.state).toBe('timed-out');
		instance.destroy();
	});
});

describe('loader edge cases', () => {
	beforeEach(() => {
		resetDom();
		delete win.HelpCenter;
	});

	function loader() {
		return new ScriptLoader({
			loaderUrl: LOADER_URL,
			timeoutMs: 100,
			retries: 0,
			retryDelayMs: 1,
			nonce: undefined,
			debug: () => undefined
		});
	}

	it('rejects with LOADER_CONFLICT when the id belongs to a non-script element', async () => {
		const div = document.createElement('div');
		div.id = LOADER_SCRIPT_ID;
		document.body.appendChild(div);
		await expect(loader().load()).rejects.toMatchObject({ code: 'LOADER_CONFLICT' });
	});

	it('rejects with LOADER_CONFLICT when the existing tag has an unparsable src', async () => {
		const script = document.createElement('script');
		script.id = LOADER_SCRIPT_ID;
		script.setAttribute('src', 'http://[');
		document.head.appendChild(script);
		await expect(loader().load()).rejects.toMatchObject({ code: 'LOADER_CONFLICT' });
	});

	it('fails an existing tag that never loads with LOADER_TIMEOUT and does not remove it', async () => {
		vi.useFakeTimers();
		const script = document.createElement('script');
		script.id = LOADER_SCRIPT_ID;
		script.src = LOADER_URL;
		document.head.appendChild(script);
		const assertion = expect(loader().load()).rejects.toMatchObject({ code: 'LOADER_TIMEOUT' });
		await vi.advanceTimersByTimeAsync(100);
		await assertion;
		expect(document.getElementById(LOADER_SCRIPT_ID)).toBe(script);
		vi.useRealTimers();
	});
});

describe('credential edge cases', () => {
	it('wraps non-Error rejections and sync throws into Error instances', async () => {
		const emitter = new Emitter<InstanceEvents>(() => undefined);
		const errors: unknown[] = [];
		emitter.on('credential-error', (e) => errors.push(e.error));
		// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
		const rejects = wrapCredential('token', () => Promise.reject('plain'), 100, emitter);
		await expect(rejects?.()).rejects.toThrow('plain');
		const throws = wrapCredential(
			'token',
			() => {
				// eslint-disable-next-line @typescript-eslint/only-throw-error
				throw 'sync plain';
			},
			100,
			emitter
		);
		await expect(throws?.()).rejects.toThrow('sync plain');
		// The async rejection reaches the event as the raw value; a sync throw is normalised to an
		// Error before it enters the promise chain, so the event sees the Error.
		expect(errors[0]).toBe('plain');
		expect(errors[1]).toBeInstanceOf(Error);
	});

	it('treats a non-string resolved value as no credential', async () => {
		const emitter = new Emitter<InstanceEvents>(() => undefined);
		const wrapped = wrapCredential('token', (() => 42) as unknown as () => string, 100, emitter);
		await expect(wrapped?.()).resolves.toBeNull();
	});
});

describe('options edge cases', () => {
	it('freezes formInitializers and drops a refreshToken string', () => {
		const out = freezeOptions(
			resolveRenderOptions(
				{ ...base, mount: '#x', formInitializers: { a: 1 }, refreshToken: 'r' },
				undefined
			)
		);
		expect(Object.isFrozen(out.formInitializers)).toBe(true);
		expect(out).not.toHaveProperty('refreshToken');
	});
});
