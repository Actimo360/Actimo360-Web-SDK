// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHelpCenter } from '../src/client.js';
import type { HelpCenterClient, PortalOptions, TreeRenderOptions } from '../src/types.js';
import {
	LOADER_URL,
	installFakeLoader,
	makeMount,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

const ids = { tenantSlug: 'acme', portalId: 'support' };

function passedOptions(fake: FakeLoader, index: number): Record<string, unknown> {
	const call = fake.calls.filter((c) => c[0] === 'render')[index];
	if (!call) throw new Error(`no render call ${String(index)}`);
	return call[1] as Record<string, unknown>;
}

describe('client.portal() validation', () => {
	const client = createHelpCenter({ loaderUrl: LOADER_URL });

	it.each<[string, unknown]>([
		['expects an options object', 'nope'],
		['tenantSlug', { portalId: 'p' }],
		['tenantSlug', { tenantSlug: '  ', portalId: 'p' }],
		['portalId', { tenantSlug: 't' }],
		['filterTags', { ...ids, filterTags: 'a' }],
		['categoryTags', { ...ids, categoryTags: [1] }],
		['user', { ...ids, user: 'me' }],
		['formInitializers', { ...ids, formInitializers: [] }],
		['token', { ...ids, token: 42 }],
		['refreshToken', { ...ids, refreshToken: {} }],
		['onRefreshToken', { ...ids, onRefreshToken: 'string-not-allowed' }],
		['readyTimeoutMs', { ...ids, readyTimeoutMs: 0 }],
		['credentialTimeoutMs', { ...ids, credentialTimeoutMs: Number.NaN }],
		['onExisting', { ...ids, onExisting: 'maybe' }]
	])('throws INVALID_OPTIONS naming %s', (fragment, options) => {
		expect(() => client.portal(options as PortalOptions)).toThrow(
			expect.objectContaining({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining(fragment)
			})
		);
		expect(() => client.portal(options as PortalOptions)).toThrow(/portal\(\)/);
	});

	it('accepts every shared option and exposes the ids', () => {
		const portal = client.portal({
			...ids,
			filterTags: ['a'],
			categoryTags: ['b'],
			user: { id: 1 },
			formInitializers: { x: 1 },
			token: 'tok',
			refreshToken: () => 'ref',
			onRefreshToken: () => 'new',
			readyTimeoutMs: 1,
			credentialTimeoutMs: 1,
			onExisting: 'replace'
		});
		expect(portal.tenantSlug).toBe('acme');
		expect(portal.portalId).toBe('support');
		expect(portal.instances).toEqual([]);
		expect(portal.getInstances('faq')).toEqual([]);
		expect(portal.getInstance('faq')).toBeUndefined();
		expect(client.state).toBe('idle');
	});
});

describe('HelpCenterPortal', () => {
	let fake: FakeLoader;
	let client: HelpCenterClient;

	beforeEach(() => {
		vi.useFakeTimers();
		resetDom();
		fake = installFakeLoader();
		client = createHelpCenter({ loaderUrl: LOADER_URL });
	});
	afterEach(() => {
		client.destroyAll();
		fake.uninstall();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	describe('render', () => {
		it('fixes tenantSlug and portalId and applies the portal defaults to every tree', async () => {
			const token = () => 'shared';
			const portal = client.portal({
				...ids,
				filterTags: ['portal-tag'],
				user: { id: 7 },
				token,
				readyTimeoutMs: 2500
			});
			const a = await portal.render({ treeId: 'faq', mount: makeMount('a') });
			const b = await portal.render({ treeId: 'guides', mount: makeMount('b') });

			for (const [instance, index] of [
				[a, 0],
				[b, 1]
			] as const) {
				expect(instance.options.tenantSlug).toBe('acme');
				expect(instance.options.portalId).toBe('support');
				expect(instance.options.filterTags).toEqual(['portal-tag']);
				expect(instance.options.user).toEqual({ id: 7 });
				expect(instance.options.token).toBe(token);
				expect(instance.options.readyTimeoutMs).toBe(2500);
				const passed = passedOptions(fake, index);
				expect(passed.tenantSlug).toBe('acme');
				expect(passed.portalId).toBe('support');
				expect(passed.filterTags).toEqual(['portal-tag']);
				expect(passed.user).toEqual({ id: 7 });
				expect(typeof passed.token).toBe('function');
			}
			expect(a.options.treeId).toBe('faq');
			expect(b.options.treeId).toBe('guides');
			expect(fake.scripts).toHaveLength(1);
		});

		it('lets a tree override a default key by key and ignores undefined overrides', async () => {
			const portal = client.portal({
				...ids,
				filterTags: ['portal-tag'],
				categoryTags: ['portal-cat'],
				readyTimeoutMs: 2500
			});
			// An explicit undefined is what a JavaScript caller or a spread of optional values
			// produces; TypeScript itself rejects it under exactOptionalPropertyTypes.
			const instance = await portal.render({
				treeId: 'faq',
				mount: makeMount(),
				filterTags: ['tree-tag'],
				categoryTags: undefined,
				readyTimeoutMs: 100
			} as unknown as TreeRenderOptions);
			expect(instance.options.filterTags).toEqual(['tree-tag']);
			expect(instance.options.categoryTags).toEqual(['portal-cat']);
			expect(instance.options.readyTimeoutMs).toBe(100);
			expect(passedOptions(fake, 0).filterTags).toEqual(['tree-tag']);
		});

		it('copies arrays and objects at portal() time so later host mutation has no effect', async () => {
			const filterTags = ['a'];
			const user: Record<string, unknown> = { id: 1 };
			const portal = client.portal({ ...ids, filterTags, user });
			filterTags.push('b');
			user.id = 2;
			const instance = await portal.render({ treeId: 'faq', mount: makeMount() });
			expect(instance.options.filterTags).toEqual(['a']);
			expect(instance.options.user).toEqual({ id: 1 });
		});

		it('accepts the same tenantSlug and portalId but rejects different ones', async () => {
			const portal = client.portal(ids);
			const same = await portal.render({
				...ids,
				treeId: 'faq',
				mount: makeMount('same')
			});
			expect(same.options.tenantSlug).toBe('acme');
			await expect(
				portal.render({ tenantSlug: 'other', treeId: 'faq', mount: makeMount('x') } as never)
			).rejects.toMatchObject({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining('tenantSlug'),
				hint: expect.stringContaining('client.portal()')
			});
			await expect(
				portal.render({ portalId: 'other', treeId: 'faq', mount: makeMount('y') } as never)
			).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
			expect(fake.calls.filter((c) => c[0] === 'render')).toHaveLength(1);
		});

		it('rejects, never throws, for bad tree options', async () => {
			const portal = client.portal(ids);
			await expect(portal.render('nope' as never)).rejects.toMatchObject({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining('portal.render()')
			});
			await expect(portal.render({ treeId: '', mount: makeMount() })).rejects.toMatchObject({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining('treeId')
			});
			await expect(portal.render({ treeId: 'faq', mount: '#missing' })).rejects.toMatchObject({
				code: 'MOUNT_NOT_FOUND'
			});
			await expect(
				portal.render({ treeId: 'faq', mount: makeMount('z'), filterTags: 'x' as never })
			).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
		});

		it('keeps ALREADY_MOUNTED and onExisting semantics per container', async () => {
			const portal = client.portal({ ...ids, onExisting: 'replace' });
			const mount = makeMount();
			const first = await portal.render({ treeId: 'faq', mount });
			await expect(
				portal.render({ treeId: 'guides', mount, onExisting: 'throw' })
			).rejects.toMatchObject({ code: 'ALREADY_MOUNTED' });
			const second = await portal.render({ treeId: 'guides', mount });
			expect(first.state).toBe('destroyed');
			expect(second.state).toBe('mounted');
			expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		});
	});

	describe('instances', () => {
		it('lists live instances of this tenant and portal, however they were rendered', async () => {
			const support = client.portal(ids);
			const sales = client.portal({ tenantSlug: 'acme', portalId: 'sales' });
			const faq1 = await support.render({ treeId: 'faq', mount: makeMount('a') });
			const guides = await support.render({ treeId: 'guides', mount: makeMount('b') });
			const faq2 = await client.render({ ...ids, treeId: 'faq', mount: makeMount('c') });
			const other = await sales.render({ treeId: 'faq', mount: makeMount('d') });
			const foreign = await client.render({
				tenantSlug: 'globex',
				portalId: 'support',
				treeId: 'faq',
				mount: makeMount('e')
			});

			expect(support.instances).toEqual([faq1, guides, faq2]);
			expect(support.getInstances('faq')).toEqual([faq1, faq2]);
			expect(support.getInstance('faq')).toBe(faq1);
			expect(support.getInstance('guides')).toBe(guides);
			expect(support.getInstance('missing')).toBeUndefined();
			expect(sales.instances).toEqual([other]);
			expect(client.instances).toEqual([faq1, guides, faq2, other, foreign]);
			expect(Object.isFrozen(support.instances)).toBe(true);

			faq1.destroy();
			expect(support.instances).toEqual([guides, faq2]);
			expect(support.getInstance('faq')).toBe(faq2);
		});
	});

	describe('destroyAll', () => {
		it('destroys only this portal, with reason destroyAll, and leaves other portals alone', async () => {
			const support = client.portal(ids);
			const sales = client.portal({ tenantSlug: 'acme', portalId: 'sales' });
			const a = await support.render({ treeId: 'faq', mount: makeMount('a') });
			const b = await support.render({ treeId: 'guides', mount: makeMount('b') });
			const other = await sales.render({ treeId: 'faq', mount: makeMount('c') });
			const reasons: string[] = [];
			a.on('destroyed', ({ reason }) => reasons.push(`a:${reason}`));
			b.on('destroyed', ({ reason }) => reasons.push(`b:${reason}`));
			other.on('destroyed', ({ reason }) => reasons.push(`other:${reason}`));

			support.destroyAll();
			expect(reasons).toEqual(['a:destroyAll', 'b:destroyAll']);
			expect(support.instances).toEqual([]);
			expect(sales.instances).toEqual([other]);
			expect(other.state).toBe('mounted');
			expect(document.querySelectorAll('iframe')).toHaveLength(1);
			expect(fake.calls.filter((c) => c[0] === 'destroy')).toEqual([
				['destroy', a.id],
				['destroy', b.id]
			]);
		});

		it('cancels only this portal’s renders still waiting for the loader', async () => {
			const support = client.portal(ids);
			const sales = client.portal({ tenantSlug: 'acme', portalId: 'sales' });
			const pendingSupport = support.render({ treeId: 'faq', mount: makeMount('a') });
			const pendingSales = sales.render({ treeId: 'faq', mount: makeMount('b') });
			support.destroyAll();
			await expect(pendingSupport).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
			const instance = await pendingSales;
			expect(instance.state).toBe('mounted');
			expect(client.instances).toEqual([instance]);
			expect(fake.calls.filter((c) => c[0] === 'render')).toHaveLength(1);
		});

		it('cancels a tree waiting for a container held by this portal, but not another portal’s', async () => {
			const support = client.portal(ids);
			const sales = client.portal({ tenantSlug: 'acme', portalId: 'sales' });
			const mount = makeMount();
			const first = support.render({ treeId: 'faq', mount });
			const waitingSupport = support.render({ treeId: 'guides', mount, onExisting: 'replace' });
			const waitingSales = sales.render({ treeId: 'faq', mount, onExisting: 'replace' });
			support.destroyAll();
			await expect(first).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
			await expect(waitingSupport).rejects.toMatchObject({ code: 'INSTANCE_DESTROYED' });
			const survivor = await waitingSales;
			expect(survivor.state).toBe('mounted');
			expect(survivor.options.portalId).toBe('sales');
			expect(client.instances).toEqual([survivor]);
			expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		});

		it('is a no-op with nothing live', () => {
			expect(() => {
				client.portal(ids).destroyAll();
			}).not.toThrow();
		});
	});

	describe('shared credentials', () => {
		it('never holds a credential string on the portal object, yet the loader still gets it', async () => {
			const portal = client.portal({
				...ids,
				token: 'SECRET-TOKEN',
				refreshToken: 'SECRET-REFRESH'
			});
			expect(JSON.stringify(portal)).not.toContain('SECRET');
			const instance = await portal.render({ treeId: 'faq', mount: makeMount() });
			expect(JSON.stringify(instance.options)).not.toContain('SECRET');
			const passed = passedOptions(fake, 0);
			await expect((passed.token as () => Promise<string | null>)()).resolves.toBe('SECRET-TOKEN');
			await expect((passed.refreshToken as () => Promise<string | null>)()).resolves.toBe(
				'SECRET-REFRESH'
			);
		});

		it('wraps the shared provider once per tree, so events stay on the tree that called it', async () => {
			const token = vi.fn(() => 'shared-token');
			const portal = client.portal({ ...ids, token, credentialTimeoutMs: 50 });
			const a = await portal.render({ treeId: 'faq', mount: makeMount('a') });
			const b = await portal.render({ treeId: 'guides', mount: makeMount('b') });
			const onA = vi.fn();
			const onB = vi.fn();
			a.on('credential-resolved', onA);
			b.on('credential-resolved', onB);

			const tokenA = passedOptions(fake, 0).token as () => Promise<string | null>;
			const tokenB = passedOptions(fake, 1).token as () => Promise<string | null>;
			expect(tokenA).not.toBe(tokenB);
			await expect(tokenA()).resolves.toBe('shared-token');
			expect(token).toHaveBeenCalledTimes(1);
			expect(onA).toHaveBeenCalledTimes(1);
			expect(onB).not.toHaveBeenCalled();
			await expect(tokenB()).resolves.toBe('shared-token');
			expect(token).toHaveBeenCalledTimes(2);
			expect(onB).toHaveBeenCalledTimes(1);
			expect(onA).toHaveBeenCalledTimes(1);
		});
	});
});

describe('client.getInstances', () => {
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

	it('filters by any combination of tenantSlug, portalId, treeId and container', async () => {
		const mountA = makeMount('a');
		const a = await client.render({ ...ids, treeId: 'faq', mount: mountA });
		const b = await client.render({ ...ids, treeId: 'guides', mount: makeMount('b') });
		const c = await client.render({
			tenantSlug: 'globex',
			portalId: 'support',
			treeId: 'faq',
			mount: makeMount('c')
		});
		expect(client.getInstances()).toEqual([a, b, c]);
		expect(client.getInstances({})).toEqual([a, b, c]);
		expect(client.getInstances({ treeId: 'faq' })).toEqual([a, c]);
		expect(client.getInstances({ tenantSlug: 'acme' })).toEqual([a, b]);
		expect(client.getInstances({ tenantSlug: 'acme', treeId: 'faq' })).toEqual([a]);
		expect(client.getInstances({ portalId: 'support', treeId: 'guides' })).toEqual([b]);
		expect(client.getInstances({ container: mountA })).toEqual([a]);
		expect(client.getInstances({ treeId: 'none' })).toEqual([]);
		expect(Object.isFrozen(client.getInstances())).toBe(true);
	});

	it('throws INVALID_OPTIONS for a malformed filter', () => {
		expect(() => client.getInstances('faq' as never)).toThrow(
			expect.objectContaining({ code: 'INVALID_OPTIONS' })
		);
		expect(() => client.getInstances({ treeId: 1 as never })).toThrow(
			expect.objectContaining({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining('treeId')
			})
		);
		expect(() => client.getInstances({ container: '#a' as never })).toThrow(
			expect.objectContaining({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining('container')
			})
		);
	});
});
