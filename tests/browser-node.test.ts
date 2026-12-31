import { afterEach, describe, expect, it } from 'vitest';
import { getBrowserEnv, isHelpCenterSupported } from '../src/browser.js';

const g = globalThis as Record<string, unknown>;

describe('environment detection without a DOM', () => {
	afterEach(() => {
		delete g.window;
		delete g.document;
	});

	it('reports no support when window is missing', () => {
		expect(isHelpCenterSupported()).toBe(false);
		expect(getBrowserEnv()).toBeNull();
	});

	it('reports no support when window exists without postMessage or addEventListener', () => {
		g.window = {};
		g.document = {};
		expect(getBrowserEnv()).toBeNull();
		g.window = { postMessage: () => undefined };
		expect(getBrowserEnv()).toBeNull();
	});

	it('reports support once both globals look like a browser', () => {
		g.window = { postMessage: () => undefined, addEventListener: () => undefined };
		g.document = {};
		expect(getBrowserEnv()).not.toBeNull();
	});

	it('needs no web address of the page, so a page opened as a file works too', async () => {
		const { Actimo360 } = await import('../src/index.js');
		g.window = {
			postMessage: () => undefined,
			addEventListener: () => undefined,
			location: { origin: 'null' }
		};
		g.document = {};
		const ids = { tenantSlug: 't', portalId: 'p', treeId: 'x' };
		expect(() => {
			new Actimo360().helpCenter(ids).destroy();
			new Actimo360({ env: 'dev' }).helpCenter(ids).destroy();
		}).not.toThrow();
	});

	it('reports no support when document is missing', () => {
		g.window = { postMessage: () => undefined, addEventListener: () => undefined };
		expect(getBrowserEnv()).toBeNull();
	});
});
