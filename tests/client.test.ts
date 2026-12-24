// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOADER_SCRIPT_ID } from '../src/constants.js';
import { createHelpCenter } from '../src/client.js';
import type { HelpCenterClient, HelpCenterInstance, RenderOptions } from '../src/types.js';
import {
	CRM_ORIGIN,
	LOADER_URL,
	installFakeLoader,
	makeMount,
	postFromEmbed,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

const base = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };

describe('createHelpCenter', () => {
	it('throws INVALID_CONFIG synchronously only for a missing loaderUrl', () => {
		expect(() => createHelpCenter({} as never)).toThrow(
			expect.objectContaining({ code: 'INVALID_CONFIG' })
		);
		expect(() => createHelpCenter({ loaderUrl: 'not a url' })).not.toThrow();
	});
});

describe('HelpCenterClient', () => {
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

	async function render(extra: Partial<RenderOptions> = {}): Promise<HelpCenterInstance> {
		return client.render({ ...base, mount, ...extra });
	}

	describe('render', () => {
		it('loads the script, calls the loader with a copy of the options, and returns an instance', async () => {
			const options: RenderOptions = {
				...base,
				mount: '#help',
				filterTags: ['x'],
				user: { id: 1 }
			};
			const instance = await client.render(options);
			expect(client.state).toBe('loaded');
			expect(instance.state).toBe('mounted');
			expect(instance.id).toMatch(/^hc_inst_/);
			expect(instance.container).toBe(mount);
			expect(instance.iframe.parentElement).toBe(mount);
			expect(client.instances).toEqual([instance]);

			const [method, passed] = fake.calls[0] as [string, Record<string, unknown>];
			expect(method).toBe('render');
			expect(passed).not.toBe(options);
			expect(passed.mount).toBe(mount);
			expect(passed.filterTags).toEqual(['x']);
			expect(passed.filterTags).not.toBe(options.filterTags);
			expect(passed.user).toEqual({ id: 1 });
			expect(passed).not.toHaveProperty('token');
			expect(passed).not.toHaveProperty('readyTimeoutMs');
		});

		it('passes every credential to the loader as a function, including string tokens', async () => {
			await render({ token: 'tok', refreshToken: 'ref', onRefreshToken: () => 'new' });
			const passed = fake.calls[0]?.[1] as Record<string, unknown>;
			expect(typeof passed.token).toBe('function');
			expect(typeof passed.refreshToken).toBe('function');
			expect(typeof passed.onRefreshToken).toBe('function');
			await expect((passed.token as () => Promise<string>)()).resolves.toBe('tok');
			await expect((passed.onRefreshToken as () => Promise<string>)()).resolves.toBe('new');
		});

		it('rejects a missing mount selector before touching the loader', async () => {
			await expect(client.render({ ...base, mount: '#nope' })).rejects.toMatchObject({
				code: 'MOUNT_NOT_FOUND'
			});
			expect(fake.calls).toHaveLength(0);
			expect(client.state).toBe('idle');
		});

		it('rejects invalid options with INVALID_OPTIONS', async () => {
			await expect(client.render({ ...base, treeId: '', mount })).rejects.toMatchObject({
				code: 'INVALID_OPTIONS'
			});
		});

		it('rejects a double mount in the same container', async () => {
			await render();
			await expect(render()).rejects.toMatchObject({ code: 'ALREADY_MOUNTED' });
			expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		});

		it('rejects a concurrent double mount even before the loader has loaded', async () => {
			const first = render();
			const second = render();
			await expect(second).rejects.toMatchObject({ code: 'ALREADY_MOUNTED' });
			await first;
			expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		});

		it('replaces an existing instance with onExisting: replace', async () => {
			const first = await render();
			const destroyed = vi.fn();
			first.on('destroyed', destroyed);
			const second = await render({ treeId: 'other', onExisting: 'replace' });
			expect(first.state).toBe('destroyed');
			expect(destroyed).toHaveBeenCalledWith({ reason: 'replace' });
			expect(client.instances).toEqual([second]);
			expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		});

		it('supports several instances in different containers', async () => {
			const other = makeMount('other');
			const [a, b] = await Promise.all([
				render(),
				client.render({ ...base, mount: other, treeId: 'b' })
			]);
			expect(a.id).not.toBe(b.id);
			expect(client.instances).toHaveLength(2);
			expect(fake.scripts).toHaveLength(1);
		});

		it('rejects with RENDER_FAILED when the loader appends nothing', async () => {
			fake.uninstall();
			fake = installFakeLoader({ skipIframe: true });
			await expect(render()).rejects.toMatchObject({ code: 'RENDER_FAILED' });
			expect(client.instances).toHaveLength(0);
		});

		it('rejects with LOADER_INCOMPATIBLE and cleans up when the iframe has no instanceId', async () => {
			fake.uninstall();
			fake = installFakeLoader({ skipInstanceId: true });
			await expect(render()).rejects.toMatchObject({ code: 'LOADER_INCOMPATIBLE' });
			expect(mount.querySelectorAll('iframe')).toHaveLength(0);
		});

		it('surfaces loader load failures and lets a later render retry', async () => {
			fake.uninstall();
			fake = installFakeLoader({ failFirst: 1 });
			const failing = createHelpCenter({ loaderUrl: LOADER_URL, loader: { retries: 0 } });
			await expect(failing.render({ ...base, mount })).rejects.toMatchObject({
				code: 'LOADER_LOAD_FAILED'
			});
			expect(failing.state).toBe('failed');
			const instance = await failing.render({ ...base, mount });
			expect(instance.state).toBe('mounted');
			expect(failing.state).toBe('loaded');
			instance.destroy();
		});

		it('wraps a loader that throws during render as RENDER_FAILED', async () => {
			await client.load();
			(window as unknown as Record<string, unknown>).HelpCenter = () => {
				throw new Error('loader exploded');
			};
			await expect(render()).rejects.toMatchObject({
				code: 'RENDER_FAILED',
				cause: expect.any(Error)
			});
		});
	});

	describe('ready detection', () => {
		it('becomes ready on HC_EMBED_READY from the right origin, source and id', async () => {
			const instance = await render();
			const ready = vi.fn();
			instance.on('ready', ready);
			const wait = instance.waitForReady();

			postFromEmbed(
				instance.iframe,
				{ type: 'HC_EMBED_READY', instanceId: instance.id },
				'https://evil.test'
			);
			postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY', instanceId: 'someone-else' });
			window.dispatchEvent(
				new MessageEvent('message', {
					origin: CRM_ORIGIN,
					data: { type: 'HC_EMBED_READY', instanceId: instance.id },
					source: window
				})
			);
			expect(instance.state).toBe('mounted');

			postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY', instanceId: instance.id });
			expect(instance.state).toBe('ready');
			expect(ready).toHaveBeenCalledWith({ readyAfterMs: expect.any(Number) });
			await expect(wait).resolves.toEqual({ readyAfterMs: expect.any(Number) });
			await expect(instance.waitForReady()).resolves.toBeDefined();
		});

		it('emits message for every accepted message and refresh-requested for refresh requests', async () => {
			const instance = await render();
			const message = vi.fn();
			const refresh = vi.fn();
			instance.on('message', message);
			instance.on('refresh-requested', refresh);
			postFromEmbed(instance.iframe, { type: 'HC_TOKEN_REFRESH_REQUEST', instanceId: instance.id });
			postFromEmbed(instance.iframe, { type: 'HC_FUTURE_THING', instanceId: instance.id, x: 1 });
			expect(refresh).toHaveBeenCalledTimes(1);
			expect(message).toHaveBeenCalledTimes(2);
			expect(message).toHaveBeenLastCalledWith({
				type: 'HC_FUTURE_THING',
				data: { type: 'HC_FUTURE_THING', instanceId: instance.id, x: 1 }
			});
		});

		it('emits timeout after readyTimeoutMs, then still accepts a late ready', async () => {
			const instance = await render({ readyTimeoutMs: 2000 });
			const timeout = vi.fn();
			instance.on('timeout', timeout);
			const wait = expect(instance.waitForReady()).rejects.toMatchObject({ code: 'READY_TIMEOUT' });
			await vi.advanceTimersByTimeAsync(2000);
			await wait;
			expect(instance.state).toBe('timed-out');
			expect(timeout).toHaveBeenCalledWith({ waitedMs: 2000 });

			postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY', instanceId: instance.id });
			expect(instance.state).toBe('ready');
		});

		it('waitForReady honours its own timeout option', async () => {
			const instance = await render({ readyTimeoutMs: 60_000 });
			const wait = expect(instance.waitForReady({ timeoutMs: 100 })).rejects.toMatchObject({
				code: 'READY_TIMEOUT'
			});
			await vi.advanceTimersByTimeAsync(100);
			await wait;
			expect(instance.state).toBe('mounted');
		});
	});

	describe('reload', () => {
		it('re-arms the timer, resets state and reassigns the iframe src', async () => {
			const instance = await render({ readyTimeoutMs: 1000 });
			postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY', instanceId: instance.id });
			expect(instance.state).toBe('ready');
			const src = instance.iframe.getAttribute('src');
			const setAttribute = vi.spyOn(instance.iframe, 'setAttribute');
			await instance.reload();
			expect(instance.state).toBe('mounted');
			expect(setAttribute).toHaveBeenCalledWith('src', src);
			await vi.advanceTimersByTimeAsync(1000);
			expect(instance.state).toBe('timed-out');
		});

		it('rejects after destroy', async () => {
			const instance = await render();
			instance.destroy();
			await expect(instance.reload()).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
		});
	});

	describe('destroy', () => {
		it('calls the loader, removes the iframe, emits destroyed, clears handlers and the listener', async () => {
			const addSpy = vi.spyOn(window, 'addEventListener');
			const removeSpy = vi.spyOn(window, 'removeEventListener');
			const instance = await render();
			expect(addSpy).toHaveBeenCalledWith('message', expect.any(Function));
			const destroyed = vi.fn();
			const ready = vi.fn();
			instance.on('destroyed', destroyed);
			instance.on('ready', ready);
			const wait = expect(instance.waitForReady()).rejects.toMatchObject({
				code: 'INSTANCE_DESTROYED'
			});

			instance.destroy();
			instance.destroy();
			await wait;
			expect(instance.state).toBe('destroyed');
			expect(fake.calls.at(-1)).toEqual(['destroy', instance.id]);
			expect(mount.querySelectorAll('iframe')).toHaveLength(0);
			expect(destroyed).toHaveBeenCalledTimes(1);
			expect(client.instances).toHaveLength(0);
			expect(removeSpy).toHaveBeenCalledWith('message', expect.any(Function));

			// A message after destroy reaches nothing.
			postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY', instanceId: instance.id });
			expect(ready).not.toHaveBeenCalled();
			expect(instance.state).toBe('destroyed');
		});

		it('removes the iframe itself when the loader global no longer knows the instance', async () => {
			const instance = await render();
			(window as unknown as Record<string, unknown>).HelpCenter = () => undefined; // second loader load
			instance.destroy();
			expect(mount.querySelectorAll('iframe')).toHaveLength(0);
		});

		it('destroyAll destroys every instance with reason destroyAll', async () => {
			const other = makeMount('other');
			const a = await render();
			const b = await client.render({ ...base, mount: other });
			const reasons: string[] = [];
			a.on('destroyed', ({ reason }) => reasons.push(reason));
			b.on('destroyed', ({ reason }) => reasons.push(reason));
			client.destroyAll();
			expect(reasons).toEqual(['destroyAll', 'destroyAll']);
			expect(client.instances).toHaveLength(0);
			expect(document.querySelectorAll('iframe')).toHaveLength(0);
		});
	});

	describe('credentials through the loader', () => {
		it('emits credential events when the loader calls the wrappers', async () => {
			const instance = await render({
				token: () => 'abc',
				onRefreshToken: () => Promise.reject(new Error('no'))
			});
			const resolved = vi.fn();
			const failed = vi.fn();
			instance.on('credential-resolved', resolved);
			instance.on('credential-error', failed);
			const passed = fake.calls[0]?.[1] as {
				token: () => Promise<string>;
				onRefreshToken: () => Promise<string>;
			};
			await passed.token();
			await passed.onRefreshToken().catch(() => undefined);
			expect(resolved).toHaveBeenCalledWith({
				step: 'token',
				durationMs: expect.any(Number),
				hasValue: true
			});
			expect(failed).toHaveBeenCalledWith({
				step: 'onRefreshToken',
				error: expect.any(Error),
				timedOut: false
			});
		});
	});

	describe('debug logging', () => {
		it('never prints credential values', async () => {
			const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
			const verbose = createHelpCenter({ loaderUrl: LOADER_URL, debug: true });
			const instance = await verbose.render({
				...base,
				mount,
				token: 'SECRET-TOKEN',
				refreshToken: 'SECRET-REFRESH'
			});
			const passed = fake.calls.at(-1)?.[1] as { token: () => Promise<string> };
			await passed.token();
			instance.destroy();
			const printed = debug.mock.calls.flat().map(String).join('\n');
			expect(printed).toContain('[Actimo360]');
			expect(printed).not.toContain('SECRET');
		});
	});

	it('exposes the script it injected under the loader id', async () => {
		await client.load();
		expect(document.getElementById(LOADER_SCRIPT_ID)).not.toBeNull();
	});
});
