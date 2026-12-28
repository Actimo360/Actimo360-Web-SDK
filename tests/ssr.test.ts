import { describe, expect, it } from 'vitest';

/**
 * The package must be importable and configurable in a server environment. These tests run in
 * the Node environment (no DOM) and fail if the entry point or createHelpCenter touch browser
 * globals.
 */
describe('SSR safety', () => {
	it('imports without touching browser globals', async () => {
		expect(typeof window).toBe('undefined');
		expect(typeof document).toBe('undefined');
		await expect(import('../src/index.js')).resolves.toBeDefined();
	});

	it('exposes exactly the documented runtime exports', async () => {
		const mod = await import('../src/index.js');
		expect(Object.keys(mod).sort()).toEqual(
			[
				'HelpCenterError',
				'createHelpCenter',
				'initActimo360',
				'isHelpCenterError',
				'isHelpCenterSupported'
			].sort()
		);
	});

	it('reports no support and rejects browser-only calls with SSR_UNAVAILABLE', async () => {
		const { createHelpCenter, isHelpCenterSupported } = await import('../src/index.js');
		expect(isHelpCenterSupported()).toBe(false);
		const client = createHelpCenter({ loaderUrl: 'https://crm.example.test/loader.js' });
		expect(client.state).toBe('idle');
		expect(client.instances).toEqual([]);
		await expect(client.load()).rejects.toMatchObject({ code: 'SSR_UNAVAILABLE' });
		await expect(
			client.render({ tenantSlug: 't', portalId: 'p', treeId: 'x', mount: '#x' })
		).rejects.toMatchObject({ code: 'SSR_UNAVAILABLE' });
		expect(() => {
			client.destroyAll();
		}).not.toThrow();
	});

	it('creates a portal at module scope and keeps its browser-only calls loud', async () => {
		const { createHelpCenter } = await import('../src/index.js');
		const client = createHelpCenter({ loaderUrl: 'https://crm.example.test/loader.js' });
		const portal = client.portal({ tenantSlug: 't', portalId: 'p', token: () => 'x' });
		expect(portal.tenantSlug).toBe('t');
		expect(portal.instances).toEqual([]);
		expect(portal.getInstance('x')).toBeUndefined();
		expect(client.getInstances({ treeId: 'x' })).toEqual([]);
		await expect(portal.render({ treeId: 'x', mount: '#x' })).rejects.toMatchObject({
			code: 'SSR_UNAVAILABLE'
		});
		expect(() => {
			portal.destroyAll();
		}).not.toThrow();
		expect(client.state).toBe('idle');
	});
});
