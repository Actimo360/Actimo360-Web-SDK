// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHelpCenter, initActimo360 } from '../src/client.js';
import type { HelpCenterBuilder, HelpCenterClient } from '../src/types.js';
import {
	LOADER_URL,
	installFakeLoader,
	makeMount,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

describe('fluent style', () => {
	let fake: FakeLoader;
	let client: HelpCenterClient;
	const start = (): HelpCenterBuilder => client.getHelpCenter('acme', 'support', 'faq');
	const passed = (index = 0): Record<string, unknown> =>
		fake.calls.filter((c) => c[0] === 'render')[index]![1] as Record<string, unknown>;
	const call = (key: string): Promise<unknown> => (passed()[key] as () => Promise<unknown>)();

	beforeEach(() => {
		resetDom();
		fake = installFakeLoader();
		client = initActimo360({ loaderUrl: LOADER_URL });
	});
	afterEach(() => {
		client.destroyAll();
		fake.uninstall();
	});

	it('initActimo360 validates like createHelpCenter and names itself in the error', () => {
		expect(() => initActimo360({} as never)).toThrow(
			expect.objectContaining({
				code: 'INVALID_CONFIG',
				message: expect.stringContaining('initActimo360()')
			})
		);
		expect(() => createHelpCenter({} as never)).toThrow(/createHelpCenter\(\)/);
	});

	it('returns the same builder from every call and touches nothing before render', () => {
		const builder = start();
		expect(
			builder
				.withFilterTags('a')
				.withTicketTags('b')
				.withUser({})
				.withFormInitializers({})
				.withToken('t')
				.withTokenAsync(async () => 't')
				.withRefreshToken('r')
				.withRefreshTokenAsync(async () => 'r')
				.withOnRefreshToken(() => 'n')
				.withOnRefreshTokenAsync(async () => 'n')
		).toBe(builder);
		expect(client.state).toBe('idle');
		expect(fake.scripts).toHaveLength(0);
	});

	it('passes everything to the loader and returns an ordinary client instance', async () => {
		const mount = makeMount();
		const instance = await start()
			.withFilterTags('a', 'b')
			.withFilterTags('c')
			.withTicketTags('vip')
			.withTicketTags('web')
			.withUser({ id: 7 })
			.withFormInitializers({ account: 'x' })
			.withTokenAsync(async () => 'access')
			.withRefreshTokenAsync(async () => 'refresh')
			.withOnRefreshTokenAsync(async () => 'renewed')
			.render('#help', { readyTimeoutMs: 1234, credentialTimeoutMs: 567 });

		expect(passed()).toMatchObject({
			tenantSlug: 'acme',
			portalId: 'support',
			treeId: 'faq',
			mount,
			filterTags: ['a', 'b', 'c'],
			categoryTags: ['vip', 'web'],
			user: { id: 7 },
			formInitializers: { account: 'x' }
		});
		await expect(call('token')).resolves.toBe('access');
		await expect(call('refreshToken')).resolves.toBe('refresh');
		await expect(call('onRefreshToken')).resolves.toBe('renewed');
		expect(client.instances).toEqual([instance]);
		expect(instance.options).toMatchObject({ readyTimeoutMs: 1234, credentialTimeoutMs: 567 });
	});

	it('accepts plain values and sync handlers, and omits what was never set', async () => {
		makeMount();
		await start()
			.withToken('access')
			.withRefreshToken('refresh')
			.withOnRefreshToken(() => 'renewed')
			.render('#help');
		await expect(call('token')).resolves.toBe('access');
		await expect(call('refreshToken')).resolves.toBe('refresh');
		await expect(call('onRefreshToken')).resolves.toBe('renewed');
		for (const key of ['filterTags', 'categoryTags', 'user', 'formInitializers']) {
			expect(passed()).not.toHaveProperty(key);
		}
	});

	it('lets the last of a method and its Async pair win', async () => {
		makeMount();
		await start()
			.withTokenAsync(async () => 'first')
			.withToken('second')
			.withRefreshToken('first')
			.withRefreshTokenAsync(async () => 'second')
			.render('#help');
		await expect(call('token')).resolves.toBe('second');
		await expect(call('refreshToken')).resolves.toBe('second');
	});

	it('keeps builders independent and renders one builder twice', async () => {
		const tagged = start().withFilterTags('a');
		const first = await tagged.render(makeMount('one'));
		tagged.withFilterTags('b');
		await tagged.render(makeMount('two'));
		await start().render(makeMount('three'));
		expect(first.options.filterTags).toEqual(['a']);
		expect(passed(0).filterTags).toEqual(['a']);
		expect(passed(1).filterTags).toEqual(['a', 'b']);
		expect(passed(2)).not.toHaveProperty('filterTags');
	});

	it('copies the user object', async () => {
		makeMount();
		const user = { id: 1 };
		const builder = start().withUser(user);
		user.id = 2;
		await builder.render('#help');
		expect(passed().user).toEqual({ id: 1 });
	});

	it('never exposes a string credential on the builder', () => {
		const builder = start().withToken('secret-a').withRefreshToken('secret-b');
		expect(JSON.stringify(builder)).not.toContain('secret');
	});

	it.each<[string, (b: HelpCenterBuilder) => unknown]>([
		['withFilterTags()', (b) => b.withFilterTags(['a'] as never)],
		['withTicketTags()', (b) => b.withTicketTags(1 as never)],
		['withUser()', (b) => b.withUser(undefined as never)],
		['withUser()', (b) => b.withUser('me' as never)],
		['withFormInitializers()', (b) => b.withFormInitializers([] as never)],
		['withToken()', (b) => b.withToken((() => 'x') as never)],
		['withTokenAsync()', (b) => b.withTokenAsync('x' as never)],
		['withRefreshToken()', (b) => b.withRefreshToken(undefined as never)],
		['withRefreshTokenAsync()', (b) => b.withRefreshTokenAsync(undefined as never)],
		['withOnRefreshToken()', (b) => b.withOnRefreshToken('x' as never)],
		['withOnRefreshTokenAsync()', (b) => b.withOnRefreshTokenAsync(undefined as never)]
	])('%s throws INVALID_OPTIONS naming itself for a wrong argument', (name, act) => {
		expect(() => act(start())).toThrow(
			expect.objectContaining({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining(name)
			})
		);
	});

	it('getHelpCenter throws for an empty id', () => {
		expect(() => client.getHelpCenter('acme', ' ', 'faq')).toThrow(/getHelpCenter\(\).*portalId/);
	});

	it('render rejects like client.render() and cannot be used to change the ids', async () => {
		await expect(start().render('#missing')).rejects.toMatchObject({ code: 'MOUNT_NOT_FOUND' });
		await expect(start().render('#missing', null as never)).rejects.toMatchObject({
			code: 'INVALID_OPTIONS'
		});
		makeMount();
		const first = await start().render('#help', { treeId: 'other' } as never);
		expect(first.options.treeId).toBe('faq');
		await expect(start().render('#help')).rejects.toMatchObject({ code: 'ALREADY_MOUNTED' });
		await start().render('#help', { onExisting: 'replace' });
		expect(first.state).toBe('destroyed');
	});
});
