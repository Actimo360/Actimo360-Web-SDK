// @vitest-environment jsdom
import { SERVER_ORIGINS } from '../src/constants.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Actimo360 } from '../src/index.js';
import type { HelpCenter } from '../src/index.js';
import { addressOf, cleanup, frameIn, ids, makeMount } from './helpers/fake-embed.js';

describe('new Actimo360()', () => {
	const made: HelpCenter[] = [];
	const track = (helpCenter: HelpCenter): HelpCenter => {
		made.push(helpCenter);
		return helpCenter;
	};
	afterEach(() => {
		for (const helpCenter of made.splice(0)) helpCenter.destroy();
		cleanup();
	});

	function originShown(actimo360: Actimo360): string {
		const mount = makeMount();
		track(actimo360.helpCenter(ids)).mount(mount).render();
		const origin = addressOf(frameIn(mount)).origin;
		cleanup();
		for (const helpCenter of made.splice(0)) helpCenter.destroy();
		return origin;
	}

	it.each([
		['no options', () => new Actimo360()],
		['empty options', () => new Actimo360({})],
		['env "prod"', () => new Actimo360({ env: 'prod' })],
		['an env that is undefined', () => new Actimo360({ env: undefined } as never)],
		['only debug', () => new Actimo360({ debug: false })]
	])('uses the live server with %s', (_label, create) => {
		expect(originShown(create())).toBe(SERVER_ORIGINS.prod);
	});

	it('uses the test server with env "dev"', () => {
		expect(originShown(new Actimo360({ env: 'dev' }))).toBe(SERVER_ORIGINS.dev);
	});

	it('gives the same Help Center with no env and with env "prod", and another one for "dev"', () => {
		const implied = track(new Actimo360().helpCenter(ids));
		expect(new Actimo360({ env: 'prod' }).helpCenter(ids)).toBe(implied);
		expect(track(new Actimo360({ env: 'dev' }).helpCenter(ids))).not.toBe(implied);
	});

	it('says which values env takes, and how to get the live server', () => {
		try {
			new Actimo360({ env: 'staging' } as never);
			expect.unreachable();
		} catch (error) {
			expect((error as Error).message).toContain('"env" must be "prod" or "dev"');
			expect((error as { hint: string }).hint).toContain('Leave "env" out');
		}
	});

	it('holds two server addresses in the source of the package: one for each env', () => {
		const known: string[] = Object.values(SERVER_ORIGINS);
		const folder = join(process.cwd(), 'src');
		for (const file of readdirSync(folder)) {
			const addresses =
				readFileSync(join(folder, file), 'utf8').match(/https?:\/\/\w[\w.-]*/g) ?? [];
			for (const address of addresses) {
				if (file === 'constants.ts' && known.includes(address)) continue;
				expect(`${file}: ${address}`).toContain('example.com');
			}
		}
		expect(Object.keys(SERVER_ORIGINS)).toEqual(['prod', 'dev']);
		// Domain names over https, never an IP address: phones keep the address for years.
		for (const origin of known) expect(origin).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]+$/);
	});

	it.each([
		['a non-object', 'prod'],
		['null', null],
		['an unknown env', { env: 'staging' }],
		['an env that is null', { env: null }],
		['an env that is an address', { env: 'https://crm.example.com' }],
		['an env that is not text', { env: 42 }],
		['a debug that is not a boolean', { debug: 'yes' }]
	])('throws INVALID_CONFIG for %s', (_label, options) => {
		expect(() => new Actimo360(options as never)).toThrow(
			expect.objectContaining({ code: 'INVALID_CONFIG' })
		);
	});
});

describe('actimo360.helpCenter()', () => {
	afterEach(cleanup);
	const actimo360 = (): Actimo360 => new Actimo360({ env: 'dev' });

	it.each([
		['no argument', undefined],
		['a missing tenantSlug', { portalId: 'p', treeId: 't' }],
		['a missing portalId', { tenantSlug: 's', treeId: 't' }],
		['a missing treeId', { tenantSlug: 's', portalId: 'p' }],
		['an empty id', { tenantSlug: 's', portalId: 'p', treeId: ' ' }],
		['an id that is not text', { tenantSlug: 's', portalId: 'p', treeId: 7 }]
	])('throws INVALID_OPTIONS for %s', (_label, value) => {
		expect(() => actimo360().helpCenter(value as never)).toThrow(
			expect.objectContaining({ code: 'INVALID_OPTIONS' })
		);
	});

	it('gives the same Help Center for the same ids, also from another Actimo360 object', () => {
		const first = actimo360().helpCenter(ids).addCategoryTags('vip');
		const second = actimo360().helpCenter({ ...ids });
		expect(second).toBe(first);
		expect(first.tenantSlug).toBe('acme');
		expect(first.portalId).toBe('support');
		expect(first.treeId).toBe('faq');
		first.destroy();
	});

	it('gives separate Help Centers for different ids or servers', () => {
		const sdk = actimo360();
		const all = [
			sdk.helpCenter(ids),
			sdk.helpCenter({ ...ids, treeId: 'billing' }),
			sdk.helpCenter({ ...ids, portalId: 'sales' }),
			sdk.helpCenter({ ...ids, tenantSlug: 'other' }),
			new Actimo360().helpCenter(ids)
		];
		expect(new Set(all).size).toBe(all.length);
		for (const helpCenter of all) helpCenter.destroy();
	});

	it('ignores a name: the three ids alone say which Help Center is meant', () => {
		const first = actimo360().helpCenter({ ...ids, name: 'main' } as never);
		expect(actimo360().helpCenter({ ...ids, name: 'popup' } as never)).toBe(first);
		expect('name' in first).toBe(false);
		first.destroy();
	});

	it('gives a new Help Center after destroy()', () => {
		const sdk = actimo360();
		const first = sdk.helpCenter(ids);
		first.destroy();
		const second = sdk.helpCenter(ids);
		expect(second).not.toBe(first);
		expect(second.state).toBe('idle');
		second.destroy();
	});
});
