import { isElement, isPlainObject } from './browser';
import { HelpCenterError } from './errors';
import type { HelpCenterIds, User, TokenProvider } from './types';

const USER_TEXT_KEYS = ['email', 'phone', 'name', 'externalId'] as const;
const USER_KEYS: readonly string[] = [...USER_TEXT_KEYS, 'metadata'];

/**
 * Makes the error for a wrong value.
 */
function invalid(scope: string, expectation: string, hint?: string): HelpCenterError {
	return new HelpCenterError(
		'INVALID_OPTIONS',
		`${scope} ${expectation}.`,
		hint === undefined ? {} : { hint }
	);
}

/**
 * Tells whether a value is text with something other than spaces in it.
 */
function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Makes a full copy, the way the browser copies a message.
 *
 * @remarks
 * A value that cannot be copied, such as a function, would stop the whole message later, so it
 * must fail here.
 */
function copyData(value: Record<string, unknown>, scope: string): Record<string, unknown> {
	try {
		return structuredClone(value);
	} catch {
		throw invalid(
			scope,
			'holds a value that cannot be sent to the Help Center',
			'Use plain data only: no functions, elements or reactive objects.'
		);
	}
}

/**
 * Checks the argument of `helpCenter()`.
 *
 * @param ids - What the app gave.
 * @returns A private copy.
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validateIds(ids: unknown): HelpCenterIds {
	const scope = 'helpCenter()';
	if (!isPlainObject(ids)) {
		throw invalid(scope, 'needs an object with tenantSlug, portalId and treeId');
	}
	const { tenantSlug, portalId, treeId } = ids;
	if (!isNonEmptyString(tenantSlug) || !isNonEmptyString(portalId) || !isNonEmptyString(treeId)) {
		throw invalid(
			scope,
			'needs tenantSlug, portalId and treeId as non-empty texts',
			'All three ids are required.'
		);
	}
	return { tenantSlug, portalId, treeId };
}

/**
 * Checks the argument of `user()`.
 *
 * @remarks
 * The Help Center page ignores a whole message when one user value has the wrong type, so a
 * wrong value must fail here, with the name of the field.
 *
 * @param details - What the app gave.
 * @returns A private copy, or `null` for "logged out".
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validateUser(details: unknown): User | null {
	const scope = 'user()';
	if (details === null) return null;
	if (!isPlainObject(details)) {
		throw invalid(
			scope,
			'needs a user object, or null for "logged out"',
			'If the user comes from an async function, await it first.'
		);
	}
	for (const key of Object.keys(details)) {
		if (!USER_KEYS.includes(key)) {
			throw invalid(
				scope,
				`does not know the field "${key}"`,
				`Use ${USER_KEYS.join(', ')}. Put anything extra in metadata.`
			);
		}
	}
	const out: User = {};
	for (const key of USER_TEXT_KEYS) {
		const value = details[key];
		if (value === undefined || value === null) continue;
		if (typeof value !== 'string') {
			throw invalid(scope, `field "${key}" must be text`, 'Convert numbers with String(value).');
		}
		out[key] = value;
	}
	const metadata = details.metadata;
	if (metadata !== undefined && metadata !== null) {
		if (!isPlainObject(metadata)) throw invalid(scope, 'field "metadata" must be an object');
		out.metadata = copyData(metadata, `${scope} field "metadata"`);
	}
	return out;
}

/**
 * Checks the arguments of the four tag functions.
 *
 * @param tags - What the app gave.
 * @param scope - The function name to use in the error.
 * @returns The same tags.
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validateTags(tags: readonly unknown[], scope: string): string[] {
	for (const tag of tags) {
		if (!isNonEmptyString(tag)) throw invalid(scope, 'takes one or more non-empty texts');
	}
	return tags as string[];
}

/**
 * Checks the argument of `token()` and `refreshToken()`.
 *
 * @param value - What the app gave.
 * @param scope - The function name to use in the error.
 * @returns The same value.
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validateCredential(value: unknown, scope: string): string | TokenProvider | null {
	if (value === null) return null;
	if (typeof value === 'function') return value as TokenProvider;
	if (isNonEmptyString(value)) return value;
	throw invalid(scope, 'needs a non-empty text, a function, or null to remove it');
}

/**
 * Checks the argument of `onRefreshToken()`.
 *
 * @param value - What the app gave.
 * @returns The same value.
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validateHandler(value: unknown): TokenProvider | null {
	if (value === null) return null;
	if (typeof value === 'function') return value as TokenProvider;
	throw invalid('onRefreshToken()', 'needs a function, or null to remove it');
}

/**
 * Checks the argument of `formInitializers()`.
 *
 * @param value - What the app gave.
 * @returns A private copy. Empty for `null`.
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validateFormInitializers(value: unknown): Record<string, unknown> {
	if (value === null) return {};
	if (!isPlainObject(value)) {
		throw invalid('formInitializers()', 'needs an object of field names and values, or null');
	}
	return copyData(value, 'formInitializers()');
}

/**
 * Checks the argument of `mount()`.
 *
 * @param value - What the app gave.
 * @returns The same value.
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validatePlace(value: unknown): string | Element {
	if (isNonEmptyString(value) || isElement(value)) return value;
	throw invalid('mount()', 'needs a CSS selector or an element');
}

/**
 * Checks the arguments of `on()` and `off()`.
 *
 * @param event - The event name the app gave.
 * @param handler - The listener the app gave.
 * @param scope - The function name to use in the error.
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS`.
 *
 * @internal
 */
export function validateListener(event: unknown, handler: unknown, scope: string): void {
	if (event !== 'ready' && event !== 'error' && event !== 'destroy') {
		throw invalid(scope, 'knows the events "ready", "error" and "destroy"');
	}
	if (typeof handler !== 'function') throw invalid(scope, 'needs a function as its listener');
}
