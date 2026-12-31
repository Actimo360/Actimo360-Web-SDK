// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import * as sdk from '../src/index.js';
import * as protocol from '../src/protocol.js';
import { cleanup, helpCenter } from './helpers/fake-embed.js';

/**
 * The names in the shared SDK document ("Help Center: how it works today, and the SDKs we
 * want"). The Kotlin and Swift SDKs use the same ones, so a rename here must fail a test.
 */
const DOCUMENT_FUNCTIONS = [
	'user',
	'addCategoryTags',
	'removeCategoryTags',
	'addFilterTags',
	'removeFilterTags',
	'token',
	'refreshToken',
	'onRefreshToken',
	'formInitializers',
	'mount',
	'render',
	'unmount',
	'destroy',
	'on'
];
/** Web additions, listed in docs/SDK_GUIDE.md section 4. */
const WEB_ADDITIONS = ['off'];

describe('names shared with the Kotlin and Swift SDKs', () => {
	afterEach(cleanup);

	it('exports the Actimo360 class with a helpCenter() function', () => {
		expect(typeof sdk.Actimo360).toBe('function');
		expect(typeof new sdk.Actimo360({ env: 'dev' }).helpCenter).toBe('function');
	});

	it('gives a Help Center with exactly the functions of the document', () => {
		const hc = helpCenter();
		const functions = Object.getOwnPropertyNames(Object.getPrototypeOf(hc)).filter(
			(name) =>
				name !== 'constructor' &&
				typeof (hc as unknown as Record<string, unknown>)[name] === 'function'
		);
		// TypeScript `private` is not private at runtime, so compare the public list only.
		for (const name of [...DOCUMENT_FUNCTIONS, ...WEB_ADDITIONS]) {
			expect(functions).toContain(name);
		}
		const typed: Record<keyof sdk.HelpCenter, true> = {
			tenantSlug: true,
			portalId: true,
			treeId: true,
			state: true,
			user: true,
			addCategoryTags: true,
			removeCategoryTags: true,
			addFilterTags: true,
			removeFilterTags: true,
			token: true,
			refreshToken: true,
			onRefreshToken: true,
			formInitializers: true,
			mount: true,
			render: true,
			unmount: true,
			destroy: true,
			on: true,
			off: true
		};
		expect(Object.keys(typed).sort()).toEqual(
			[...DOCUMENT_FUNCTIONS, ...WEB_ADDITIONS, 'tenantSlug', 'portalId', 'treeId', 'state'].sort()
		);
	});

	it('returns the same Help Center from every function except destroy()', () => {
		const hc = helpCenter();
		const listener = (): void => undefined;
		expect(hc.user({ email: 'alex@example.com' })).toBe(hc);
		expect(hc.addCategoryTags('vip')).toBe(hc);
		expect(hc.removeCategoryTags('vip')).toBe(hc);
		expect(hc.addFilterTags('billing')).toBe(hc);
		expect(hc.removeFilterTags('billing')).toBe(hc);
		expect(hc.token('abc')).toBe(hc);
		expect(hc.refreshToken('def')).toBe(hc);
		expect(hc.onRefreshToken(() => 'ghi')).toBe(hc);
		expect(hc.formInitializers({ subject: 'Hi' })).toBe(hc);
		expect(hc.render()).toBe(hc);
		expect(hc.mount(document.body)).toBe(hc);
		expect(hc.unmount()).toBe(hc);
		expect(hc.on('ready', listener)).toBe(hc);
		expect(hc.off('ready', listener)).toBe(hc);
		const result: unknown = (hc.destroy as () => unknown)();
		expect(result).toBeUndefined();
	});

	it('uses the message names of the page protocol', () => {
		expect(protocol).toMatchObject({
			HC_EMBED_READY: 'HC_EMBED_READY',
			HC_SET_CONTEXT: 'HC_SET_CONTEXT',
			HC_TOKEN_REFRESH_REQUEST: 'HC_TOKEN_REFRESH_REQUEST',
			HC_TOKEN_REFRESH_RESPONSE: 'HC_TOKEN_REFRESH_RESPONSE',
			HC_TOKEN_REFRESH_FAILED: 'HC_TOKEN_REFRESH_FAILED',
			RENEWAL_REJECTED: 'RENEWAL_REJECTED',
			NO_REFRESH_HANDLER: 'NO_REFRESH_HANDLER'
		});
	});
});
