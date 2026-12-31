// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, helpCenter } from './helpers/fake-embed.js';

const invalid = expect.objectContaining({ code: 'INVALID_OPTIONS' });

describe('checking what the app passes in', () => {
	afterEach(cleanup);

	it.each([
		['no argument', undefined],
		['text', 'alex@example.com'],
		['a list', []],
		['a number as externalId', { externalId: 42 }],
		['a number as phone', { phone: 8801000000000 }],
		['a list as metadata', { metadata: [] }],
		['a field it does not know', { email: 'a@example.com', id: '1' }]
	])('user() throws INVALID_OPTIONS for %s', (_label, value) => {
		expect(() => helpCenter().user(value as never)).toThrow(invalid);
	});

	it('user() names the wrong field and says what to do', () => {
		try {
			helpCenter().user({ externalId: 42 } as never);
			expect.unreachable();
		} catch (error) {
			expect((error as Error).message).toContain('externalId');
			expect((error as { hint: string }).hint).toContain('String(value)');
		}
	});

	it('user() accepts every documented field, null, and empty values', () => {
		const hc = helpCenter();
		expect(
			hc.user({
				email: 'alex@example.com',
				phone: '+8801000000000',
				name: 'Alex',
				externalId: 'u1',
				metadata: { plan: 'pro' }
			})
		).toBe(hc);
		expect(hc.user({ email: undefined, name: null } as never)).toBe(hc);
		expect(hc.user({})).toBe(hc);
		expect(hc.user(null)).toBe(hc);
	});

	it.each(['addCategoryTags', 'removeCategoryTags', 'addFilterTags', 'removeFilterTags'] as const)(
		'%s() takes only non-empty texts',
		(method) => {
			const hc = helpCenter();
			expect(() => hc[method]('ok', '')).toThrow(invalid);
			expect(() => hc[method](7 as never)).toThrow(invalid);
			expect(() => hc[method](['a', 'b'] as never)).toThrow(invalid);
			expect(hc[method]()).toBe(hc);
			expect(hc[method]('a', 'b')).toBe(hc);
		}
	);

	it.each(['token', 'refreshToken'] as const)('%s() takes text, a function or null', (method) => {
		const hc = helpCenter();
		expect(() => hc[method]('')).toThrow(invalid);
		expect(() => hc[method](42 as never)).toThrow(invalid);
		expect(() => hc[method](undefined as never)).toThrow(invalid);
		expect(hc[method]('abc')).toBe(hc);
		expect(hc[method](() => 'abc')).toBe(hc);
		expect(hc[method](null)).toBe(hc);
	});

	it('onRefreshToken() takes a function or null, never text', () => {
		const hc = helpCenter();
		expect(() => hc.onRefreshToken('abc' as never)).toThrow(invalid);
		expect(hc.onRefreshToken(() => 'abc')).toBe(hc);
		expect(hc.onRefreshToken(null)).toBe(hc);
	});

	it('formInitializers() takes an object or null', () => {
		const hc = helpCenter();
		expect(() => hc.formInitializers('x' as never)).toThrow(invalid);
		expect(() => hc.formInitializers([] as never)).toThrow(invalid);
		expect(hc.formInitializers({ subject: 'Hi' })).toBe(hc);
		expect(hc.formInitializers(null)).toBe(hc);
	});

	it('mount() takes a selector or an element', () => {
		const hc = helpCenter();
		expect(() => hc.mount('')).toThrow(invalid);
		expect(() => hc.mount(null as never)).toThrow(invalid);
		expect(() => hc.mount({} as never)).toThrow(invalid);
		expect(() => hc.mount(document.createTextNode('x') as never)).toThrow(invalid);
		expect(hc.mount('#anything')).toBe(hc);
		expect(hc.mount(document.createElement('div'))).toBe(hc);
	});

	it('keeps its own copy of what it was given', async () => {
		const { fromPage, frameIn, makeMount, watch, settle } = await import('./helpers/fake-embed.js');
		const { vi } = await import('vitest');
		vi.useFakeTimers();
		const mount = makeMount();
		const user = { email: 'alex@example.com', metadata: { plan: 'pro' } };
		const form = { subject: 'Hi' };
		helpCenter().user(user).formInitializers(form).mount(mount).render();
		user.email = 'changed@example.com';
		form.subject = 'changed';
		const iframe = frameIn(mount);
		const { sent } = watch(iframe);
		fromPage(iframe, 'HC_EMBED_READY');
		await settle();
		expect(sent[0]?.payload).toMatchObject({
			user: { email: 'alex@example.com' },
			formInitializers: { subject: 'Hi' }
		});
		vi.useRealTimers();
	});
});
