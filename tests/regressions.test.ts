// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	cleanup,
	frameIn,
	fromPage,
	helpCenter,
	makeMount,
	settle,
	watch
} from './helpers/fake-embed.js';

/** Bugs found by review. Each test failed before its fix. */
describe('regressions', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('shows again when an app page opens a second time with a new element', () => {
		const first = makeMount();
		const hc = helpCenter().mount('#help').render();
		first.remove(); // the app left the page without calling unmount()
		const second = makeMount();
		helpCenter().mount('#help').render();
		expect(second.querySelectorAll('iframe')).toHaveLength(1);
		expect(hc.state).toBe('loading');
	});

	it('shows again on render() alone when its element was replaced', () => {
		const first = makeMount();
		const hc = helpCenter().mount('#help').render();
		first.remove();
		const second = makeMount();
		hc.render();
		expect(second.querySelectorAll('iframe')).toHaveLength(1);
	});

	it('retries when mount() is called again after the element was missing', () => {
		const hc = helpCenter().render();
		expect(() => hc.mount('#help')).toThrow(expect.objectContaining({ code: 'MOUNT_NOT_FOUND' }));
		const mount = makeMount();
		hc.mount('#help');
		expect(mount.querySelectorAll('iframe')).toHaveLength(1);
	});

	it.each([
		['user() metadata', () => helpCenter().user({ metadata: { run: () => 1 } })],
		['formInitializers()', () => helpCenter().formInitializers({ run: () => 1 })]
	])('%s refuses a value the browser cannot send', (_label, call) => {
		expect(call).toThrow(expect.objectContaining({ code: 'INVALID_OPTIONS' }));
	});

	it('keeps its own copy of nested values', async () => {
		const mount = makeMount();
		const metadata = { plan: { level: 'pro' } };
		helpCenter().user({ metadata }).mount(mount).render();
		metadata.plan.level = 'changed';
		const { sent } = watch(frameIn(mount));
		fromPage(frameIn(mount), 'HC_EMBED_READY');
		await settle();
		expect(sent[0]?.payload?.user).toEqual({ metadata: { plan: { level: 'pro' } } });
	});

	it('never sends the old token after it was renewed', async () => {
		const mount = makeMount();
		const answers: ((value: string) => void)[] = [];
		const hc = helpCenter()
			.token('old')
			.onRefreshToken(() => 'fresh')
			.mount(mount)
			.render();
		const { sent } = watch(frameIn(mount));
		fromPage(frameIn(mount), 'HC_EMBED_READY');
		await settle();
		// A context is on its way, waiting for a slow function, when the token is renewed.
		hc.refreshToken(() => new Promise<string>((resolve) => answers.push(resolve)));
		await settle();
		fromPage(frameIn(mount), 'HC_TOKEN_REFRESH_REQUEST');
		await settle();
		for (const answer of answers) answer('second');
		await settle();
		const last = sent[sent.length - 1];
		expect(last?.type).toBe('HC_SET_CONTEXT');
		expect(last?.payload).toMatchObject({ token: 'fresh', refreshToken: 'second' });
	});

	/** Shows a Help Center and plays the page's "I have opened" message. */
	async function open(hc: ReturnType<typeof helpCenter>) {
		const mount = makeMount();
		hc.mount(mount).render();
		const iframe = frameIn(mount);
		const { sent } = watch(iframe);
		fromPage(iframe, 'HC_EMBED_READY');
		await settle();
		return { mount, iframe, sent };
	}

	it('does not reload when a filter tag is removed and added again together', async () => {
		const hc = helpCenter().addFilterTags('billing', 'orders');
		const { mount, iframe } = await open(hc);
		hc.removeFilterTags('billing').addFilterTags('billing');
		await settle();
		expect(frameIn(mount)).toBe(iframe);
	});

	it.each([
		[
			'a promise as the user',
			() => helpCenter().user(Promise.resolve({ email: 'a@b.c' }) as never)
		],
		['a Map as metadata', () => helpCenter().user({ metadata: new Map() as never })],
		['a Date as form values', () => helpCenter().formInitializers(new Date() as never)]
	])('refuses %s', (_label, call) => {
		expect(call).toThrow(expect.objectContaining({ code: 'INVALID_OPTIONS' }));
	});

	it("renews the new user's token while the old user's renewal is still running", async () => {
		const answers: ((value: string) => void)[] = [];
		const hc = helpCenter()
			.user({ email: 'alex@example.com' })
			.onRefreshToken(() => new Promise<string>((resolve) => answers.push(resolve)));
		const { iframe, sent } = await open(hc);
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		hc.user({ email: 'sam@example.com' });
		await settle();
		expect(sent.filter((m) => m.type === 'HC_TOKEN_REFRESH_FAILED')).toHaveLength(1);

		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		expect(answers).toHaveLength(2);
		answers[0]?.('alex-token');
		await settle();
		answers[1]?.('sam-token');
		await settle();
		expect(sent.filter((m) => m.type === 'HC_TOKEN_REFRESH_RESPONSE')).toEqual([
			expect.objectContaining({ payload: { token: 'sam-token' } })
		]);
		expect(sent.filter((m) => m.type === 'HC_TOKEN_REFRESH_FAILED')).toHaveLength(1);
		expect(JSON.stringify(sent)).not.toContain('alex-token');
	});

	it('keeps a token removed when that happens during a renewal', async () => {
		let answer: (value: string) => void = () => undefined;
		const hc = helpCenter()
			.token('old')
			.onRefreshToken(() => new Promise<string>((resolve) => (answer = resolve)));
		const { iframe, sent } = await open(hc);
		fromPage(iframe, 'HC_TOKEN_REFRESH_REQUEST');
		hc.token(null);
		answer('fresh');
		await settle();
		hc.addCategoryTags('vip');
		await settle();
		expect(sent[sent.length - 1]?.payload).toMatchObject({ token: null, categoryTags: ['vip'] });
	});
});
