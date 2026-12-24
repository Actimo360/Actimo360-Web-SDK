import { afterEach, describe, expect, it } from 'vitest';
import { getBrowserEnv, getLoaderGlobal, isHelpCenterSupported } from '../src/env.js';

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
		expect(getLoaderGlobal(g.window as Window)).toBeUndefined();
	});

	it('reports no support when document is missing', () => {
		g.window = { postMessage: () => undefined, addEventListener: () => undefined };
		expect(getBrowserEnv()).toBeNull();
	});
});
