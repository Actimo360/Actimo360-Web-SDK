import { describe, expect, it } from 'vitest';

/**
 * The package must be importable and configurable in a server environment. These tests run in
 * the Node environment (no DOM) and fail if the entry point touches browser globals.
 */
describe('SSR safety', () => {
	const ids = { tenantSlug: 't', portalId: 'p', treeId: 'x' };

	it('imports without touching browser globals', async () => {
		expect(typeof window).toBe('undefined');
		expect(typeof document).toBe('undefined');
		await expect(import('../src/index.js')).resolves.toBeDefined();
	});

	it('exposes exactly the documented runtime exports', async () => {
		const mod = await import('../src/index.js');
		expect(Object.keys(mod).sort()).toEqual(
			['Actimo360', 'HelpCenterError', 'isHelpCenterError', 'isHelpCenterSupported'].sort()
		);
	});

	it('stores every setting on the server and only refuses to show', async () => {
		const { Actimo360, isHelpCenterSupported } = await import('../src/index.js');
		expect(isHelpCenterSupported()).toBe(false);
		const helpCenter = new Actimo360({ env: 'dev' })
			.helpCenter(ids)
			.user({ email: 'alex@example.com' })
			.addCategoryTags('vip')
			.addFilterTags('billing')
			.token('abc')
			.refreshToken(() => 'def')
			.onRefreshToken(() => 'ghi')
			.formInitializers({ subject: 'Hi' })
			.mount('#help');
		expect(helpCenter.state).toBe('idle');
		expect(() => helpCenter.render()).toThrow(expect.objectContaining({ code: 'SSR_UNAVAILABLE' }));
		expect(helpCenter.unmount().state).toBe('idle');
		expect(() => {
			helpCenter.destroy();
		}).not.toThrow();
	});

	it('needs no options on the server', async () => {
		const { Actimo360 } = await import('../src/index.js');
		const helpCenter = new Actimo360().helpCenter(ids).user({ email: 'alex@example.com' });
		expect(helpCenter.state).toBe('idle');
		expect(() => helpCenter.mount('#help').render()).toThrow(
			expect.objectContaining({ code: 'SSR_UNAVAILABLE' })
		);
	});

	it('never shares a Help Center between two requests on the server', async () => {
		const { Actimo360 } = await import('../src/index.js');
		const actimo360 = new Actimo360({ env: 'dev' });
		expect(actimo360.helpCenter(ids)).not.toBe(actimo360.helpCenter(ids));
	});
});
