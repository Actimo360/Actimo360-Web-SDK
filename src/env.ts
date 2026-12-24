import { LOADER_GLOBAL_NAME } from './constants.js';

/**
 * Browser globals, obtained through `globalThis` so that nothing in this package reads
 * `window` or `document` directly. Every caller must handle the `null` case.
 */
export interface BrowserEnv {
	window: Window & typeof globalThis;
	document: Document;
}

/** Shape of the function the loader installs. A host stub has a `q` array; the real loader has none. */
export type LoaderGlobal = ((method: string, ...args: unknown[]) => void) & { q?: unknown };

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

/** `true` only in a browser with a DOM and postMessage. Never throws. */
export function isHelpCenterSupported(): boolean {
	return getBrowserEnv() !== null;
}

export function getLoaderGlobal(win: Window): LoaderGlobal | undefined {
	const value = (win as unknown as Record<string, unknown>)[LOADER_GLOBAL_NAME];
	return typeof value === 'function' ? (value as LoaderGlobal) : undefined;
}

/**
 * The loader replaces the host's stub (a function carrying a `q` array) with its own function,
 * which carries no `q`. That difference is the only observable sign that the loader has run.
 */
export function hasLoaderExecuted(win: Window): boolean {
	const global = getLoaderGlobal(win);
	return global !== undefined && !Array.isArray(global.q);
}

export function isElement(value: unknown): value is Element {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value as { nodeType?: unknown }).nodeType === 1 &&
		typeof (value as { querySelectorAll?: unknown }).querySelectorAll === 'function'
	);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
