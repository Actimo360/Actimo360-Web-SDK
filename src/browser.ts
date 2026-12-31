/**
 * The browser globals the SDK works with.
 *
 * @internal
 */
export interface BrowserEnv {
	window: Window & typeof globalThis;
	document: Document;
}

/**
 * Gets the browser globals through `globalThis`, so that nothing in this package reads `window`
 * or `document` directly.
 *
 * @returns The globals, or `null` when there is no browser, such as during server rendering.
 *
 * @internal
 */
export function getBrowserEnv(): BrowserEnv | null {
	const g = globalThis as { window?: unknown; document?: unknown };
	if (typeof g.window !== 'object' || g.window === null) return null;
	if (typeof g.document !== 'object' || g.document === null) return null;
	const win = g.window as Window & typeof globalThis;
	if (typeof win.postMessage !== 'function' || typeof win.addEventListener !== 'function') {
		return null;
	}
	return { window: win, document: g.document as Document };
}

/**
 * Tells whether a Help Center can be shown here. Never throws.
 *
 * @returns `true` in a browser, `false` during server rendering.
 */
export function isHelpCenterSupported(): boolean {
	return getBrowserEnv() !== null;
}

/**
 * Tells whether a value is a page element, including one from another window.
 *
 * @internal
 */
export function isElement(value: unknown): value is Element {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value as { nodeType?: unknown }).nodeType === 1 &&
		typeof (value as { appendChild?: unknown }).appendChild === 'function'
	);
}

/**
 * Tells whether a value is an ordinary object. Lists and built-in objects such as a promise, a
 * `Map` or a `Date` are not.
 *
 * @internal
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Object.prototype.toString.call(value) === '[object Object]';
}
