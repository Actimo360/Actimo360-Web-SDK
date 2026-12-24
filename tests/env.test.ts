// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getBrowserEnv, hasLoaderExecuted, isElement, isHelpCenterSupported } from '../src/env.js';

describe('environment detection in a browser', () => {
	it('reports support when window and document exist', () => {
		expect(isHelpCenterSupported()).toBe(true);
		expect(getBrowserEnv()?.document).toBe(document);
	});

	it('distinguishes a host stub from the executed loader', () => {
		const w = window as unknown as Record<string, unknown>;
		expect(hasLoaderExecuted(window)).toBe(false);
		const stub = Object.assign(() => undefined, { q: [] as unknown[] });
		w.HelpCenter = stub;
		expect(hasLoaderExecuted(window)).toBe(false);
		w.HelpCenter = () => undefined;
		expect(hasLoaderExecuted(window)).toBe(true);
		delete w.HelpCenter;
	});

	it('recognises elements without instanceof', () => {
		expect(isElement(document.createElement('div'))).toBe(true);
		expect(isElement(document.createTextNode('x'))).toBe(false);
		expect(isElement({})).toBe(false);
		expect(isElement(null)).toBe(false);
	});
});
