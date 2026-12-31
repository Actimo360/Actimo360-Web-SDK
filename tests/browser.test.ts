// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getBrowserEnv, isElement, isHelpCenterSupported, isPlainObject } from '../src/browser.js';

describe('environment detection in a browser', () => {
	it('reports support when window and document exist', () => {
		expect(isHelpCenterSupported()).toBe(true);
		expect(getBrowserEnv()?.document).toBe(document);
	});

	it('recognises elements without instanceof', () => {
		expect(isElement(document.createElement('div'))).toBe(true);
		expect(isElement(document.createTextNode('x'))).toBe(false);
		expect(isElement({})).toBe(false);
		expect(isElement(null)).toBe(false);
	});

	it('recognises plain objects', () => {
		expect(isPlainObject({})).toBe(true);
		expect(isPlainObject(Object.create(null))).toBe(true);
		expect(isPlainObject([])).toBe(false);
		expect(isPlainObject(new Map())).toBe(false);
		expect(isPlainObject(Promise.resolve())).toBe(false);
		expect(isPlainObject(null)).toBe(false);
		expect(isPlainObject('x')).toBe(false);
	});
});
