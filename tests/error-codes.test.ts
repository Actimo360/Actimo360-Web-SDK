// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HELP_CENTER_ERROR_CODES, type HelpCenterErrorCode } from '../src/errors.js';
import { Actimo360, type HelpCenter } from '../src/index.js';
import { cleanup, frameIn, fromPage, helpCenter, makeMount, settle } from './helpers/fake-embed.js';

/**
 * One scenario per error code. If a code is added to HELP_CENTER_ERROR_CODES without a
 * scenario here, the final test fails.
 */
describe('every error code has a reproducible scenario', () => {
	const produced = new Set<HelpCenterErrorCode>();

	function thrown(run: () => unknown): HelpCenterErrorCode {
		try {
			run();
		} catch (error) {
			const code = (error as { code: HelpCenterErrorCode }).code;
			produced.add(code);
			return code;
		}
		throw new Error('expected an error');
	}

	function listen(hc: HelpCenter): HelpCenterErrorCode[] {
		const codes: HelpCenterErrorCode[] = [];
		hc.on('error', (error) => {
			produced.add(error.code);
			codes.push(error.code);
		});
		return codes;
	}

	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('SSR_UNAVAILABLE: showing without a browser', () => {
		const hc = helpCenter().mount('#help');
		vi.stubGlobal('document', undefined);
		expect(thrown(() => hc.render())).toBe('SSR_UNAVAILABLE');
		vi.unstubAllGlobals();
	});

	it('INVALID_CONFIG: an env the SDK does not know', () => {
		expect(thrown(() => new Actimo360({ env: 'staging' } as never))).toBe('INVALID_CONFIG');
	});

	it('INVALID_OPTIONS: a missing id', () => {
		expect(thrown(() => new Actimo360().helpCenter({ tenantSlug: 'acme' } as never))).toBe(
			'INVALID_OPTIONS'
		);
	});

	it('MOUNT_NOT_FOUND: a selector that matches nothing', () => {
		expect(thrown(() => helpCenter().mount('#missing').render())).toBe('MOUNT_NOT_FOUND');
	});

	it('CREDENTIAL_FAILED: the token function rejects', async () => {
		const hc = helpCenter().token(() => Promise.reject(new Error('denied')));
		const codes = listen(hc);
		const mount = makeMount();
		hc.mount(mount).render();
		fromPage(frameIn(mount), 'HC_EMBED_READY');
		await settle();
		expect(codes).toEqual(['CREDENTIAL_FAILED']);
	});

	it('INSTANCE_DESTROYED: using a Help Center after destroy()', () => {
		const hc = helpCenter();
		hc.destroy();
		expect(thrown(() => hc.render())).toBe('INSTANCE_DESTROYED');
	});

	it('covers every code', () => {
		expect([...produced].sort()).toEqual([...HELP_CENTER_ERROR_CODES].sort());
	});
});
