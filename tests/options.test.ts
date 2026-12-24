// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/constants.js';
import { freezeOptions, resolveRenderOptions } from '../src/options.js';
import type { RenderOptions } from '../src/types.js';

const base: RenderOptions = { tenantSlug: 't', portalId: 'p', treeId: 'tree', mount: '#x' };

describe('resolveRenderOptions', () => {
	it('applies defaults and copies arrays and objects', () => {
		const tags = ['a'];
		const user = { id: 1 };
		const out = resolveRenderOptions({ ...base, filterTags: tags, user }, undefined);
		expect(out.readyTimeoutMs).toBe(DEFAULTS.readyTimeoutMs);
		expect(out.credentialTimeoutMs).toBe(DEFAULTS.credentialTimeoutMs);
		expect(out.onExisting).toBe('throw');
		expect(out.filterTags).toEqual(['a']);
		expect(out.filterTags).not.toBe(tags);
		expect(out.user).toEqual(user);
		expect(out.user).not.toBe(user);
	});

	it('lets client defaults override built-ins and options override client defaults', () => {
		const out = resolveRenderOptions(
			{ ...base, credentialTimeoutMs: 50 },
			{ readyTimeoutMs: 1234, credentialTimeoutMs: 999, onExisting: 'replace' }
		);
		expect(out.readyTimeoutMs).toBe(1234);
		expect(out.credentialTimeoutMs).toBe(50);
		expect(out.onExisting).toBe('replace');
	});

	it.each([
		['tenantSlug', { ...base, tenantSlug: '' }],
		['portalId', { ...base, portalId: 42 as unknown as string }],
		['treeId', { ...base, treeId: '   ' }],
		['mount', { ...base, mount: {} as unknown as Element }],
		['mount', { ...base, mount: '' }],
		['filterTags', { ...base, filterTags: 'a' as unknown as string[] }],
		['categoryTags', { ...base, categoryTags: [1] as unknown as string[] }],
		['user', { ...base, user: [] as unknown as Record<string, never> }],
		['formInitializers', { ...base, formInitializers: 'x' as unknown as Record<string, never> }],
		['token', { ...base, token: 5 as unknown as string }],
		['refreshToken', { ...base, refreshToken: {} as unknown as string }],
		['onRefreshToken', { ...base, onRefreshToken: 'str' as unknown as () => string }],
		['readyTimeoutMs', { ...base, readyTimeoutMs: 0 }],
		['credentialTimeoutMs', { ...base, credentialTimeoutMs: Number.NaN }],
		['onExisting', { ...base, onExisting: 'maybe' as 'throw' }]
	])('rejects a bad %s with INVALID_OPTIONS naming the option', (name, options) => {
		expect(() => resolveRenderOptions(options, undefined)).toThrow(
			expect.objectContaining({
				code: 'INVALID_OPTIONS',
				message: expect.stringContaining(`"${name}"`)
			})
		);
	});

	it('rejects a non-object', () => {
		expect(() => resolveRenderOptions(null as unknown as RenderOptions, undefined)).toThrow(
			expect.objectContaining({ code: 'INVALID_OPTIONS' })
		);
	});

	it('accepts an element mount and functions for every credential', () => {
		const el = document.createElement('div');
		const fn = () => 'x';
		const out = resolveRenderOptions(
			{ ...base, mount: el, token: fn, refreshToken: fn, onRefreshToken: fn },
			undefined
		);
		expect(out.mount).toBe(el);
		expect(out.token).toBe(fn);
		expect(out.onRefreshToken).toBe(fn);
	});
});

describe('freezeOptions', () => {
	it('returns a deeply frozen snapshot', () => {
		const out = freezeOptions(
			resolveRenderOptions({ ...base, filterTags: ['a'], user: { id: 1 }, token: 's' }, undefined)
		);
		expect(Object.isFrozen(out)).toBe(true);
		expect(Object.isFrozen(out.filterTags)).toBe(true);
		expect(Object.isFrozen(out.user)).toBe(true);
		expect(out).not.toHaveProperty('token'); // credential strings are never kept
		expect(out).not.toHaveProperty('categoryTags');
	});
});
