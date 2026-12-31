// @vitest-environment jsdom
import { SERVER_ORIGINS } from '../src/constants.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Actimo360 } from '../src/index.js';
import type { HelpCenterError } from '../src/index.js';
import {
	SERVER,
	addressOf,
	cleanup,
	frameIn,
	fromPage,
	helpCenter,
	ids,
	instanceIdOf,
	makeMount,
	settle,
	watch
} from './helpers/fake-embed.js';

let mount: HTMLElement;

beforeEach(() => {
	vi.useFakeTimers();
	mount = makeMount();
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** Shows a Help Center and plays the page's "I have opened" message. */
async function shown(
	hc = helpCenter()
): Promise<{ hc: typeof hc; iframe: HTMLIFrameElement } & ReturnType<typeof watch>> {
	hc.mount(mount).render();
	const iframe = frameIn(mount);
	const watched = watch(iframe);
	fromPage(iframe, 'HC_EMBED_READY');
	await settle();
	return { hc, iframe, ...watched };
}

describe('showing', () => {
	it('shows nothing until both mount() and render() were called, in either order', () => {
		const first = helpCenter().render();
		expect(first.state).toBe('idle');
		first.mount(mount);
		expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		expect(first.state).toBe('loading');

		const other = makeMount('other');
		const second = helpCenter({ treeId: 'second' }).mount('#other');
		expect(other.querySelector('iframe')).toBeNull();
		second.render();
		expect(other.querySelectorAll('iframe')).toHaveLength(1);
	});

	it('builds the page address from the ids, tags and user', () => {
		helpCenter({ tenantSlug: 'a b', treeId: 'x/y' })
			.addFilterTags('billing', 'vip only')
			.mount(mount)
			.render();
		const url = addressOf(frameIn(mount));
		expect(url.origin).toBe(SERVER);
		expect(url.pathname).toBe('/embed/a%20b/support/x%2Fy');
		expect(url.searchParams.getAll('tags[]')).toEqual(['billing', 'vip only']);
		expect(url.searchParams.get('visibility')).toBe('public');
		expect(url.searchParams.get('instanceId')).toMatch(/^hc_inst_\d+_\d+$/);
	});

	it('asks for the signed-in view when there is a user', () => {
		helpCenter().user({ email: 'alex@example.com' }).mount(mount).render();
		expect(addressOf(frameIn(mount)).searchParams.get('visibility')).toBe('authenticated');
	});

	it('gives the iframe the same attributes as the loader', () => {
		helpCenter().mount(mount).render();
		const iframe = frameIn(mount);
		expect(iframe.title).toBe('Help Center');
		expect(iframe.getAttribute('loading')).toBe('lazy');
		expect(iframe.getAttribute('allow')).toBe('clipboard-write');
		expect(iframe.style.getPropertyValue('height')).toBe('100%');
		expect(iframe.style.getPropertyPriority('height')).toBe('important');
		expect(iframe.style.getPropertyValue('border')).toMatch(/^0/);
	});

	it('does nothing when render() is called while it is shown', () => {
		const hc = helpCenter().mount(mount).render();
		const iframe = frameIn(mount);
		expect(hc.render().render()).toBe(hc);
		expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		expect(frameIn(mount)).toBe(iframe);
	});

	it('throws MOUNT_NOT_FOUND for a missing element, and render() retries', () => {
		const hc = helpCenter().mount('#later');
		expect(() => hc.render()).toThrow(expect.objectContaining({ code: 'MOUNT_NOT_FOUND' }));
		expect(hc.state).toBe('idle');
		const later = makeMount('later');
		hc.render();
		expect(later.querySelectorAll('iframe')).toHaveLength(1);
	});

	it('throws INVALID_OPTIONS for a selector the browser rejects', () => {
		const hc = helpCenter().mount('##bad');
		expect(() => hc.render()).toThrow(expect.objectContaining({ code: 'INVALID_OPTIONS' }));
	});

	it('leaves window.HelpCenter of an existing loader snippet alone', () => {
		const w = window as unknown as Record<string, unknown>;
		const existing = (): void => undefined;
		w.HelpCenter = existing;
		helpCenter().mount(mount).render();
		expect(w.HelpCenter).toBe(existing);
		expect(document.getElementById('hc-loader-script')).toBeNull();
		delete w.HelpCenter;
	});
});

describe('finding out who the customer is', () => {
	it('answers HC_EMBED_READY with the whole context, sent only to the server', async () => {
		const ready = vi.fn();
		const hc = helpCenter()
			.user({ email: 'alex@example.com', name: 'Alex', metadata: { plan: 'pro' } })
			.addCategoryTags('vip', 'web-portal')
			.addFilterTags('billing')
			.token('token-text')
			.refreshToken(() => Promise.resolve('refresh-fn'))
			.formInitializers({ subject: 'Hello' })
			.on('ready', ready);
		expect(hc.state).toBe('idle');
		const { iframe, sent, origins } = await shown(hc);

		expect(hc.state).toBe('ready');
		expect(ready).toHaveBeenCalledWith({ readyAfterMs: expect.any(Number) });
		expect(origins).toEqual([SERVER]);
		expect(sent).toEqual([
			{
				type: 'HC_SET_CONTEXT',
				instanceId: instanceIdOf(iframe),
				payload: {
					token: 'token-text',
					refreshToken: 'refresh-fn',
					user: { email: 'alex@example.com', name: 'Alex', metadata: { plan: 'pro' } },
					filterTags: ['billing'],
					categoryTags: ['vip', 'web-portal'],
					formInitializers: { subject: 'Hello' }
				}
			}
		]);
	});

	it('sends a guest as null values and empty lists', async () => {
		const { sent } = await shown();
		expect(sent[0]?.payload).toEqual({
			token: null,
			refreshToken: null,
			user: null,
			filterTags: [],
			categoryTags: [],
			formInitializers: {}
		});
	});

	it('answers again when the page says it opened again', async () => {
		const token = vi.fn(() => 'abc');
		const { iframe, sent } = await shown(helpCenter().token(token));
		fromPage(iframe, 'HC_EMBED_READY');
		await settle();
		expect(sent).toHaveLength(2);
		expect(token).toHaveBeenCalledTimes(2);
	});

	it('ignores messages from another origin, window or page load', async () => {
		const hc = helpCenter().mount(mount).render();
		const iframe = frameIn(mount);
		const { sent } = watch(iframe);
		fromPage(iframe, 'HC_EMBED_READY', { origin: 'https://evil.example.test' });
		fromPage(iframe, 'HC_EMBED_READY', { source: window });
		fromPage(iframe, 'HC_EMBED_READY', { source: null });
		fromPage(iframe, 'HC_EMBED_READY', { instanceId: 'hc_inst_0_0' });
		window.dispatchEvent(new MessageEvent('message', { origin: SERVER, data: 'text' }));
		await settle();
		expect(sent).toEqual([]);
		expect(hc.state).toBe('loading');
	});

	it('keeps two Help Centers on one page apart', async () => {
		const otherMount = makeMount('other');
		const a = helpCenter({ treeId: 'a' }).user({ email: 'a@example.com' }).mount(mount).render();
		const b = helpCenter({ treeId: 'b' }).addCategoryTags('from-b').mount(otherMount).render();
		const sentA = watch(frameIn(mount)).sent;
		const sentB = watch(frameIn(otherMount)).sent;
		fromPage(frameIn(otherMount), 'HC_EMBED_READY');
		await settle();
		expect(sentA).toEqual([]);
		expect(a.state).toBe('loading');
		expect(b.state).toBe('ready');
		expect(sentB[0]?.payload).toMatchObject({ user: null, categoryTags: ['from-b'] });
	});

	it('reports a failing token function and still sends the rest', async () => {
		const errors: HelpCenterError[] = [];
		const hc = helpCenter()
			.user({ email: 'alex@example.com' })
			.token(() => Promise.reject(new Error('auth down')))
			.refreshToken(() => {
				throw new Error('sync boom');
			})
			.on('error', (error) => errors.push(error));
		const { sent } = await shown(hc);
		expect(errors.map((error) => error.code)).toEqual(['CREDENTIAL_FAILED', 'CREDENTIAL_FAILED']);
		// The two functions run side by side, so either failure may come first.
		expect(errors.map((error) => error.message).sort()).toEqual([
			'The refreshToken function failed: sync boom',
			'The token function failed: auth down'
		]);
		expect(sent[0]?.payload).toMatchObject({
			token: null,
			refreshToken: null,
			user: { email: 'alex@example.com' }
		});
	});

	it('waits for a token function as long as it takes, with no time limit', async () => {
		let answer: (token: string) => void = () => undefined;
		const errors: HelpCenterError[] = [];
		const hc = helpCenter()
			.token(() => new Promise<string>((resolve) => (answer = resolve)))
			.on('error', (error) => errors.push(error));
		const { sent } = await shown(hc);
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(sent).toEqual([]);
		expect(errors).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
		answer('late');
		await settle();
		expect(sent[0]?.payload).toMatchObject({ token: 'late' });
	});

	it('treats an empty or non-text token as no token', async () => {
		const hc = helpCenter()
			.token(() => '')
			.refreshToken(() => 42 as never);
		const { sent } = await shown(hc);
		expect(sent[0]?.payload).toMatchObject({ token: null, refreshToken: null });
	});

	it('has no time limit for the page: it reports nothing and accepts a page that opens late', async () => {
		const errors: HelpCenterError[] = [];
		const hc = helpCenter()
			.on('error', (error) => errors.push(error))
			.mount(mount)
			.render();
		const iframe = frameIn(mount);
		const { sent } = watch(iframe);
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(errors).toEqual([]);
		expect(hc.state).toBe('loading');
		expect(vi.getTimerCount()).toBe(0);
		fromPage(iframe, 'HC_EMBED_READY');
		await settle();
		expect(hc.state).toBe('ready');
		expect(sent).toHaveLength(1);
	});
});

describe('changing things while it is on the screen', () => {
	it('sends one user replaced by another as a message, without a reload', async () => {
		const { hc, iframe, sent } = await shown(
			helpCenter().user({ email: 'alex@example.com', phone: '+8801000000000' })
		);
		const id = instanceIdOf(iframe);
		hc.user({ email: 'sam@example.com' });
		await settle();
		expect(instanceIdOf(iframe)).toBe(id);
		expect(sent).toHaveLength(2);
		// Sam replaces Alex completely: Alex's phone number is gone.
		expect(sent[1]?.payload?.user).toEqual({ email: 'sam@example.com' });
	});

	it('sends tokens, ticket tags and form values as a message, without a reload', async () => {
		const { hc, iframe, sent } = await shown();
		const id = instanceIdOf(iframe);
		hc.addCategoryTags('vip');
		await settle();
		hc.token('abc');
		await settle();
		hc.refreshToken('def');
		await settle();
		hc.formInitializers({ subject: 'Hi' });
		await settle();
		hc.removeCategoryTags('vip');
		await settle();
		expect(instanceIdOf(iframe)).toBe(id);
		expect(sent.slice(1).map((message) => message.payload)).toEqual([
			{
				token: null,
				refreshToken: null,
				user: null,
				filterTags: [],
				categoryTags: ['vip'],
				formInitializers: {}
			},
			{
				token: 'abc',
				refreshToken: null,
				user: null,
				filterTags: [],
				categoryTags: ['vip'],
				formInitializers: {}
			},
			{
				token: 'abc',
				refreshToken: 'def',
				user: null,
				filterTags: [],
				categoryTags: ['vip'],
				formInitializers: {}
			},
			{
				token: 'abc',
				refreshToken: 'def',
				user: null,
				filterTags: [],
				categoryTags: ['vip'],
				formInitializers: { subject: 'Hi' }
			},
			{
				token: 'abc',
				refreshToken: 'def',
				user: null,
				filterTags: [],
				categoryTags: [],
				formInitializers: { subject: 'Hi' }
			}
		]);
	});

	it('sends one message for changes made together', async () => {
		const { hc, sent } = await shown();
		hc.addCategoryTags('vip').token('abc').formInitializers({ a: 1 }).addCategoryTags('gold');
		await settle();
		expect(sent).toHaveLength(2);
		expect(sent[1]?.payload).toMatchObject({ token: 'abc', categoryTags: ['vip', 'gold'] });
	});

	it('sends nothing for a tag that is already there or was never there', async () => {
		const { hc, iframe, sent } = await shown(
			helpCenter().addCategoryTags('vip').addFilterTags('billing')
		);
		const id = instanceIdOf(iframe);
		hc.addCategoryTags('vip').removeCategoryTags('gold');
		hc.addFilterTags('billing').removeFilterTags('other');
		await settle();
		expect(sent).toHaveLength(1);
		expect(instanceIdOf(iframe)).toBe(id);
	});

	it('reloads the page when the topic tags change, once for calls made together', async () => {
		const ready = vi.fn();
		const { hc, iframe, sent } = await shown(helpCenter().on('ready', ready));
		const id = instanceIdOf(iframe);
		hc.addFilterTags('billing').addFilterTags('orders', 'returns').removeFilterTags('orders');
		expect(instanceIdOf(iframe)).toBe(id);
		await settle();

		const current = frameIn(mount);
		const url = addressOf(current);
		expect(url.searchParams.getAll('tags[]')).toEqual(['billing', 'returns']);
		expect(instanceIdOf(current)).not.toBe(id);
		expect(mount.querySelectorAll('iframe')).toHaveLength(1);
		expect(hc.state).toBe('loading');
		expect(sent).toHaveLength(1);

		// The reloaded page has a new window; a message from the old page load is ignored.
		const reloaded = watch(current).sent;
		fromPage(current, 'HC_EMBED_READY', { instanceId: id });
		await settle();
		expect(reloaded).toEqual([]);

		fromPage(current, 'HC_EMBED_READY');
		await settle();
		expect(hc.state).toBe('ready');
		expect(reloaded).toHaveLength(1);
		expect(ready).toHaveBeenCalledTimes(2);
	});

	it('does not reload when topic tags end up unchanged', async () => {
		const { hc, iframe, sent } = await shown(helpCenter().addFilterTags('billing'));
		const id = instanceIdOf(iframe);
		hc.addFilterTags('orders').removeFilterTags('orders');
		await settle();
		expect(instanceIdOf(iframe)).toBe(id);
		expect(hc.state).toBe('ready');
		expect(sent).toHaveLength(2);
	});

	it('reloads when a guest logs in and when a user logs out', async () => {
		const { hc, iframe } = await shown();
		const guestId = instanceIdOf(iframe);
		hc.user({ externalId: 'u1' });
		await settle();
		expect(addressOf(frameIn(mount)).searchParams.get('visibility')).toBe('authenticated');
		const userId = instanceIdOf(frameIn(mount));
		expect(userId).not.toBe(guestId);

		fromPage(frameIn(mount), 'HC_EMBED_READY');
		await settle();
		hc.user(null);
		await settle();
		expect(addressOf(frameIn(mount)).searchParams.get('visibility')).toBe('public');
		expect(instanceIdOf(frameIn(mount))).not.toBe(userId);
	});

	it('keeps changes made before the page opened for the first answer', async () => {
		const hc = helpCenter().mount(mount).render();
		const iframe = frameIn(mount);
		const { sent } = watch(iframe);
		hc.addCategoryTags('vip').token('abc');
		await settle();
		expect(sent).toEqual([]);
		fromPage(iframe, 'HC_EMBED_READY');
		await settle();
		expect(sent).toHaveLength(1);
		expect(sent[0]?.payload).toMatchObject({ token: 'abc', categoryTags: ['vip'] });
	});
});

describe('the user and their tokens', () => {
	it('keeps the tags when the user changes', async () => {
		const { hc, sent } = await shown(
			helpCenter().user({ email: 'alex@example.com' }).addCategoryTags('vip')
		);
		hc.user({ email: 'sam@example.com' });
		await settle();
		expect(sent[1]?.payload).toMatchObject({ categoryTags: ['vip'] });
	});

	it('forgets a token given as text when the user changes', async () => {
		const { hc, sent } = await shown(
			helpCenter().user({ email: 'alex@example.com' }).token('alex-token').refreshToken('alex-r')
		);
		hc.user({ email: 'sam@example.com' });
		await settle();
		expect(sent[1]?.payload).toMatchObject({
			token: null,
			refreshToken: null,
			user: { email: 'sam@example.com' }
		});
	});

	it('forgets a token given as text when the user logs out', async () => {
		const { hc } = await shown(
			helpCenter().user({ email: 'alex@example.com' }).token('alex-token')
		);
		hc.user(null);
		await settle();
		const { sent } = watch(frameIn(mount));
		fromPage(frameIn(mount), 'HC_EMBED_READY');
		await settle();
		expect(sent[0]?.payload).toMatchObject({ token: null, user: null });
	});

	it('keeps a token function when the user changes, and asks it again', async () => {
		let current = 'alex-token';
		const { hc, sent } = await shown(
			helpCenter()
				.user({ email: 'alex@example.com' })
				.token(() => current)
		);
		current = 'sam-token';
		hc.user({ email: 'sam@example.com' });
		await settle();
		expect(sent[1]?.payload).toMatchObject({ token: 'sam-token' });
	});

	it('keeps a token set before the first user, and when the same user is given again', async () => {
		const { hc, sent } = await shown(helpCenter().token('abc').user({ email: 'alex@example.com' }));
		expect(sent[0]?.payload).toMatchObject({ token: 'abc' });
		hc.user({ email: 'alex@example.com', name: 'Alex Doe' });
		await settle();
		expect(sent[1]?.payload).toMatchObject({
			token: 'abc',
			user: { email: 'alex@example.com', name: 'Alex Doe' }
		});
	});

	it('throws away a token that was still loading for the old user', async () => {
		const answers: ((token: string) => void)[] = [];
		const hc = helpCenter()
			.user({ email: 'alex@example.com' })
			.token(() => new Promise<string>((resolve) => answers.push(resolve)));
		const { sent } = await shown(hc);
		expect(answers).toHaveLength(1);

		hc.user({ email: 'sam@example.com' });
		await settle();
		expect(answers).toHaveLength(2);
		answers[0]?.('alex-token');
		await settle();
		expect(sent).toEqual([]);

		answers[1]?.('sam-token');
		await settle();
		expect(sent).toHaveLength(1);
		expect(sent[0]?.payload).toMatchObject({
			token: 'sam-token',
			user: { email: 'sam@example.com' }
		});
	});
});

describe('when the token stops working', () => {
	it('answers a refresh request with the new token and keeps it for later', async () => {
		const onRefreshToken = vi.fn(() => Promise.resolve('fresh'));
		const { hc, iframe, sent, origins } = await shown(
			helpCenter().user({ email: 'alex@example.com' }).token('old').onRefreshToken(onRefreshToken)
		);
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		expect(sent[1]).toEqual({
			type: 'HC_TOKEN_REFRESH_RESPONSE',
			instanceId: instanceIdOf(iframe),
			payload: { token: 'fresh' }
		});
		expect(origins).toEqual([SERVER, SERVER]);

		hc.addCategoryTags('vip');
		await settle();
		expect(sent[2]?.payload).toMatchObject({ token: 'fresh' });
	});

	it('says NO_REFRESH_HANDLER and reports it when there is no onRefreshToken', async () => {
		const errors: HelpCenterError[] = [];
		const { iframe, sent } = await shown(helpCenter().on('error', (error) => errors.push(error)));
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		expect(sent[1]).toEqual({
			type: 'HC_TOKEN_REFRESH_FAILED',
			instanceId: instanceIdOf(iframe),
			error: 'NO_REFRESH_HANDLER'
		});
		expect(errors.map((error) => error.code)).toEqual(['CREDENTIAL_FAILED']);
	});

	it.each([
		['rejects', () => Promise.reject(new Error('session ended')), 'session ended'],
		['returns nothing', () => null, 'returned no token']
	])('says RENEWAL_REJECTED when the function %s', async (_label, handler, detail) => {
		const errors: HelpCenterError[] = [];
		const { hc, iframe, sent } = await shown(
			helpCenter()
				.token('old')
				.onRefreshToken(handler)
				.on('error', (error) => errors.push(error))
		);
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		expect(sent[1]).toMatchObject({ type: 'HC_TOKEN_REFRESH_FAILED', error: 'RENEWAL_REJECTED' });
		expect(sent[1]?.detail).toContain(detail);
		expect(errors.map((error) => error.code)).toEqual(['CREDENTIAL_FAILED']);

		hc.addCategoryTags('vip');
		await settle();
		expect(sent[2]?.payload).toMatchObject({ token: 'old' });
	});

	it('waits for onRefreshToken as long as it takes, with no time limit', async () => {
		let answer: (token: string) => void = () => undefined;
		const errors: HelpCenterError[] = [];
		const { iframe, sent } = await shown(
			helpCenter()
				.onRefreshToken(() => new Promise<string>((resolve) => (answer = resolve)))
				.on('error', (error) => errors.push(error))
		);
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(sent).toHaveLength(1);
		expect(errors).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
		answer('late');
		await settle();
		expect(sent[1]).toMatchObject({
			type: 'HC_TOKEN_REFRESH_RESPONSE',
			payload: { token: 'late' }
		});
	});

	it('calls onRefreshToken once for requests that arrive together', async () => {
		let answer: (token: string) => void = () => undefined;
		const onRefreshToken = vi.fn(
			() =>
				new Promise<string>((resolve) => {
					answer = resolve;
				})
		);
		const { iframe, sent } = await shown(helpCenter().onRefreshToken(onRefreshToken));
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		answer('fresh');
		await settle();
		expect(onRefreshToken).toHaveBeenCalledTimes(1);
		expect(sent.slice(1).map((message) => message.type)).toEqual(['HC_TOKEN_REFRESH_RESPONSE']);

		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		expect(onRefreshToken).toHaveBeenCalledTimes(2);
	});

	it('throws away a renewed token when the user changed meanwhile', async () => {
		let answer: (token: string) => void = () => undefined;
		const { hc, iframe, sent } = await shown(
			helpCenter()
				.user({ email: 'alex@example.com' })
				.token('alex-token')
				.onRefreshToken(
					() =>
						new Promise<string>((resolve) => {
							answer = resolve;
						})
				)
		);
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		hc.user({ email: 'sam@example.com' });
		await settle();
		answer('alex-fresh');
		await settle();

		const types = sent.slice(1).map((message) => message.type);
		expect(types).toEqual(['HC_TOKEN_REFRESH_FAILED', 'HC_SET_CONTEXT']);
		expect(JSON.stringify(sent)).not.toContain('alex-fresh');
		hc.addCategoryTags('vip');
		await settle();
		expect(sent[3]?.payload).toMatchObject({ token: null, user: { email: 'sam@example.com' } });
	});
});

describe('moving, hiding and destroying', () => {
	it('moves to a new place when mount() is called again', async () => {
		const { hc, iframe } = await shown(helpCenter().addCategoryTags('vip'));
		const other = makeMount('other');
		hc.mount(other);
		expect(mount.querySelector('iframe')).toBeNull();
		const moved = frameIn(other);
		expect(moved).not.toBe(iframe);
		const { sent } = watch(moved);
		fromPage(moved, 'HC_EMBED_READY');
		await settle();
		expect(sent[0]?.payload).toMatchObject({ categoryTags: ['vip'] });
	});

	it('does nothing when mount() gets the place it already has', async () => {
		const { hc, iframe } = await shown();
		hc.mount(mount).mount('#help');
		expect(frameIn(mount)).toBe(iframe);
		expect(hc.state).toBe('ready');
	});

	it('unmount() takes it off the screen and remembers the settings', async () => {
		const { hc, iframe } = await shown(
			helpCenter().user({ email: 'alex@example.com' }).addCategoryTags('vip').token('abc')
		);
		const spy = vi.spyOn(window, 'removeEventListener');
		expect(hc.unmount()).toBe(hc);
		expect(mount.querySelector('iframe')).toBeNull();
		expect(hc.state).toBe('idle');
		expect(spy).toHaveBeenCalledWith('message', expect.any(Function));
		expect(hc.unmount().state).toBe('idle');
		fromPage(iframe, 'HC_EMBED_READY');
		await vi.advanceTimersByTimeAsync(20_000);

		hc.render();
		const again = frameIn(mount);
		const { sent } = watch(again);
		fromPage(again, 'HC_EMBED_READY');
		await settle();
		expect(sent[0]?.payload).toMatchObject({
			token: 'abc',
			user: { email: 'alex@example.com' },
			filterTags: [],
			categoryTags: ['vip']
		});
	});

	it('tells the destroy listeners once, after it is off the screen, and then forgets them', async () => {
		const { hc } = await shown();
		const seen: string[] = [];
		hc.on('destroy', (payload) => {
			seen.push(`${hc.state}:${String(mount.querySelector('iframe') === null)}:${String(payload)}`);
		});
		const removed = vi.fn();
		hc.on('destroy', removed).off('destroy', removed);
		hc.destroy();
		hc.destroy();
		expect(seen).toEqual(['destroyed:true:undefined']);
		expect(removed).not.toHaveBeenCalled();
	});

	it('destroy() takes it off the screen and forgets everything', async () => {
		const ready = vi.fn();
		const { hc } = await shown(helpCenter().addCategoryTags('vip').on('ready', ready));
		hc.destroy();
		expect(mount.querySelector('iframe')).toBeNull();
		expect(hc.state).toBe('destroyed');
		expect(() => {
			hc.destroy();
		}).not.toThrow();

		const fresh = helpCenter();
		expect(fresh).not.toBe(hc);
		const { sent } = await shown(fresh);
		expect(sent[0]?.payload).toMatchObject({ categoryTags: [] });
		expect(ready).toHaveBeenCalledTimes(1);
	});

	it.each([
		['user', (hc: ReturnType<typeof helpCenter>) => hc.user(null)],
		['addCategoryTags', (hc: ReturnType<typeof helpCenter>) => hc.addCategoryTags('a')],
		['removeCategoryTags', (hc: ReturnType<typeof helpCenter>) => hc.removeCategoryTags('a')],
		['addFilterTags', (hc: ReturnType<typeof helpCenter>) => hc.addFilterTags('a')],
		['removeFilterTags', (hc: ReturnType<typeof helpCenter>) => hc.removeFilterTags('a')],
		['token', (hc: ReturnType<typeof helpCenter>) => hc.token(null)],
		['refreshToken', (hc: ReturnType<typeof helpCenter>) => hc.refreshToken(null)],
		['onRefreshToken', (hc: ReturnType<typeof helpCenter>) => hc.onRefreshToken(null)],
		['formInitializers', (hc: ReturnType<typeof helpCenter>) => hc.formInitializers(null)],
		['mount', (hc: ReturnType<typeof helpCenter>) => hc.mount('#help')],
		['render', (hc: ReturnType<typeof helpCenter>) => hc.render()],
		['unmount', (hc: ReturnType<typeof helpCenter>) => hc.unmount()],
		['on', (hc: ReturnType<typeof helpCenter>) => hc.on('ready', () => undefined)]
	])('%s() throws INSTANCE_DESTROYED after destroy()', (_name, call) => {
		const hc = helpCenter();
		hc.destroy();
		expect(() => call(hc)).toThrow(expect.objectContaining({ code: 'INSTANCE_DESTROYED' }));
	});
});

describe('two Help Centers of the same portal and tree', () => {
	it('never lets a user, token, tag, form value or refresh of one reach the other', async () => {
		const otherMount = makeMount('other');
		const a = helpCenter({ treeId: 'a' })
			.user({ email: 'alex@example.com', metadata: { side: 'A-meta' } })
			.token('A-token')
			.refreshToken(() => 'A-refresh')
			.onRefreshToken(() => 'A-fresh')
			.addCategoryTags('A-category')
			.addFilterTags('A-filter')
			.formInitializers({ subject: 'A-subject' })
			.mount(mount)
			.render();
		const b = helpCenter({ treeId: 'b' }).mount(otherMount).render();
		const frameA = frameIn(mount);
		const frameB = frameIn(otherMount);
		const sentA = watch(frameA).sent;
		const sentB = watch(frameB).sent;
		fromPage(frameA, 'HC_EMBED_READY');
		fromPage(frameB, 'HC_EMBED_READY');
		await settle();

		// B is a guest with nothing, although A has everything.
		expect(sentB.map((message) => message.payload)).toEqual([
			{
				token: null,
				refreshToken: null,
				user: null,
				filterTags: [],
				categoryTags: [],
				formInitializers: {}
			}
		]);
		expect(frameB.src).not.toContain('A-filter');
		expect(addressOf(frameB).searchParams.get('visibility')).toBe('public');

		// A refresh, a new user, and removing A do not touch B.
		const addressB = frameB.src;
		fromPage(frameA, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		a.user({ email: 'sam@example.com' }).addCategoryTags('A-second');
		await settle();
		a.unmount();
		a.destroy();
		await settle();
		expect(sentA.length).toBeGreaterThan(2);
		expect(sentB).toHaveLength(1);
		expect(frameB.src).toBe(addressB);
		expect(b.state).toBe('ready');

		// B asking for a new token never reaches A's function.
		fromPage(frameB, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		expect(sentB[1]).toMatchObject({ error: 'NO_REFRESH_HANDLER' });
		expect(JSON.stringify(sentB)).not.toMatch(/A-|alex@|sam@/);
	});

	it('ignores a message from one page that carries the id of the other', async () => {
		const otherMount = makeMount('other');
		helpCenter({ treeId: 'a' }).token('A-token').mount(mount).render();
		const b = helpCenter({ treeId: 'b' }).mount(otherMount).render();
		const sentA = watch(frameIn(mount)).sent;
		const sentB = watch(frameIn(otherMount)).sent;
		fromPage(frameIn(otherMount), 'HC_EMBED_READY', { instanceId: instanceIdOf(frameIn(mount)) });
		await settle();
		expect(sentA).toEqual([]);
		expect(sentB).toEqual([]);
		expect(b.state).toBe('loading');
	});
});

describe('on() and off()', () => {
	it('adds listeners, removes them with off(), and survives a throwing listener', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const first = vi.fn(() => {
			throw new Error('listener bug');
		});
		const second = vi.fn();
		const removed = vi.fn();
		const hc = helpCenter().on('ready', first).on('ready', second).on('ready', removed);
		expect(hc.off('ready', removed)).toBe(hc);
		await shown(hc);
		expect(first).toHaveBeenCalledTimes(1);
		expect(second).toHaveBeenCalledTimes(1);
		expect(removed).not.toHaveBeenCalled();
		expect(consoleError).toHaveBeenCalledTimes(1);
	});

	it('calls listeners in the order they were added, and keeps the same listener once', async () => {
		const order: string[] = [];
		const first = (): void => void order.push('first');
		const second = (): void => void order.push('second');
		await shown(helpCenter().on('ready', first).on('ready', second).on('ready', first));
		expect(order).toEqual(['first', 'second']);
	});

	it('still calls a listener that an earlier listener removed during the same event', async () => {
		const later = vi.fn();
		const hc = helpCenter();
		hc.on('ready', () => hc.off('ready', later)).on('ready', later);
		await shown(hc);
		expect(later).toHaveBeenCalledTimes(1);
		hc.addFilterTags('billing');
		await settle();
		fromPage(frameIn(mount), 'HC_EMBED_READY');
		expect(later).toHaveBeenCalledTimes(1);
	});

	it('keeps "ready" and "error" listeners apart', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const onReady = vi.fn();
		const onError = vi.fn();
		const hc = helpCenter().on('ready', onReady).on('error', onError);
		await shown(hc.token(() => Promise.reject(new Error('auth down'))));
		expect(onReady).toHaveBeenCalledWith({ readyAfterMs: expect.any(Number) as number });
		expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'CREDENTIAL_FAILED' }));
		expect(consoleError).not.toHaveBeenCalled();
	});

	it('writes a failure to the console when nobody listens for "error"', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		await shown(helpCenter().token(() => Promise.reject(new Error('auth down'))));
		expect(consoleError).toHaveBeenCalledTimes(1);
		expect(String(consoleError.mock.calls[0]?.[1])).toContain('CREDENTIAL_FAILED');
	});

	it('never puts a token value in an error or a log', async () => {
		const logged: string[] = [];
		for (const method of ['error', 'debug', 'warn', 'log'] as const) {
			vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
				logged.push(args.map(String).join(' '));
			});
		}
		const made = new (await import('../src/index.js')).Actimo360({ env: 'dev', debug: true })
			.helpCenter({ tenantSlug: 'acme', portalId: 'support', treeId: 'secret-check' })
			.user({ email: 'alex@example.com' })
			.token('SECRET-TOKEN')
			.refreshToken(() => 'SECRET-REFRESH')
			.onRefreshToken(() => 'SECRET-FRESH');
		const { hc, iframe } = await shown(made);
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		hc.destroy();
		expect(logged.length).toBeGreaterThan(0);
		expect(logged.join('\n')).not.toContain('SECRET');
	});

	it.each([
		['an unknown event', 'closed', () => undefined],
		['a listener that is not a function', 'ready', 'nope']
	])('throws INVALID_OPTIONS for %s', (_label, event, handler) => {
		const hc = helpCenter();
		expect(() => hc.on(event as never, handler as never)).toThrow(
			expect.objectContaining({ code: 'INVALID_OPTIONS' })
		);
		expect(() => hc.off(event as never, handler as never)).toThrow(
			expect.objectContaining({ code: 'INVALID_OPTIONS' })
		);
	});
});

describe('the server', () => {
	it('opens the page from the live server without env, and talks only to that server', async () => {
		const hc = new Actimo360()
			.helpCenter(ids)
			.user({ email: 'alex@example.com' })
			.mount(mount)
			.render();
		const iframe = frameIn(mount);
		const { sent, origins } = watch(iframe);
		expect(addressOf(iframe).origin).toBe(SERVER_ORIGINS.prod);

		// `fromPage` speaks from the test server by default, which is another server here.
		fromPage(iframe, 'HC_EMBED_READY');
		expect(hc.state).toBe('loading');
		fromPage(iframe, 'HC_EMBED_READY', { origin: SERVER_ORIGINS.prod });
		await settle();
		expect(hc.state).toBe('ready');
		expect(sent.map((message) => message.type)).toEqual(['HC_SET_CONTEXT']);
		expect(origins).toEqual([SERVER_ORIGINS.prod]);
		hc.destroy();
	});
});
