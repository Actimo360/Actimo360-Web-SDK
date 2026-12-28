import { DEFAULTS } from './constants.js';
import { isElement, isPlainObject } from './env.js';
import { HelpCenterError } from './errors.js';
import type {
	CredentialProvider,
	HelpCenterConfig,
	PortalOptions,
	RenderOptions,
	TreeRenderOptions
} from './types.js';

export interface ResolvedRenderOptions {
	tenantSlug: string;
	portalId: string;
	treeId: string;
	mount: string | Element;
	filterTags: readonly string[] | undefined;
	categoryTags: readonly string[] | undefined;
	user: Record<string, unknown> | undefined;
	formInitializers: Record<string, unknown> | undefined;
	token: RenderOptions['token'];
	refreshToken: RenderOptions['refreshToken'];
	onRefreshToken: RenderOptions['onRefreshToken'];
	readyTimeoutMs: number;
	credentialTimeoutMs: number;
	onExisting: 'throw' | 'replace';
}

function invalid(option: string, expectation: string, scope = 'render()'): HelpCenterError {
	return new HelpCenterError('INVALID_OPTIONS', `${scope} option "${option}" ${expectation}.`);
}

export function requireNonEmptyString(value: unknown, option: string, scope?: string): string {
	if (typeof value !== 'string' || value.trim().length === 0) {
		throw invalid(option, 'must be a non-empty string', scope);
	}
	return value;
}

export function optionalStringArray(
	value: unknown,
	option: string,
	scope?: string
): readonly string[] | undefined {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
		throw invalid(option, 'must be an array of strings', scope);
	}
	return [...value];
}

export function optionalObject(
	value: unknown,
	option: string,
	scope?: string
): Record<string, unknown> | undefined {
	if (value === undefined) return undefined;
	if (!isPlainObject(value)) throw invalid(option, 'must be a plain object', scope);
	return { ...value };
}

export function optionalCredential(
	value: unknown,
	option: string,
	allowString: boolean,
	scope?: string
): RenderOptions['token'] {
	if (value === undefined) return undefined;
	if (typeof value === 'function') return value as RenderOptions['onRefreshToken'];
	if (allowString && typeof value === 'string') return value;
	throw invalid(
		option,
		allowString ? 'must be a string or a function' : 'must be a function',
		scope
	);
}

function optionalPositiveNumber(
	value: unknown,
	option: string,
	fallback: number,
	scope?: string
): number {
	if (value === undefined) return fallback;
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
		throw invalid(option, 'must be a positive number of milliseconds', scope);
	}
	return value;
}

export function resolveRenderOptions(
	options: RenderOptions,
	defaults: HelpCenterConfig['defaults']
): ResolvedRenderOptions {
	if (!isPlainObject(options)) {
		throw new HelpCenterError('INVALID_OPTIONS', 'render() expects an options object.');
	}
	const raw = options as Record<string, unknown>;
	const mount = raw.mount;
	if (typeof mount !== 'string' && !isElement(mount)) {
		throw invalid('mount', 'must be a CSS selector string or an Element');
	}
	if (typeof mount === 'string' && mount.trim().length === 0) {
		throw invalid('mount', 'must be a non-empty selector');
	}
	const onExisting = raw.onExisting ?? defaults?.onExisting ?? DEFAULTS.onExisting;
	if (onExisting !== 'throw' && onExisting !== 'replace') {
		throw invalid('onExisting', `must be "throw" or "replace"`);
	}
	const onRefreshToken = optionalCredential(raw.onRefreshToken, 'onRefreshToken', false);

	return {
		tenantSlug: requireNonEmptyString(raw.tenantSlug, 'tenantSlug'),
		portalId: requireNonEmptyString(raw.portalId, 'portalId'),
		treeId: requireNonEmptyString(raw.treeId, 'treeId'),
		mount,
		filterTags: optionalStringArray(raw.filterTags, 'filterTags'),
		categoryTags: optionalStringArray(raw.categoryTags, 'categoryTags'),
		user: optionalObject(raw.user, 'user'),
		formInitializers: optionalObject(raw.formInitializers, 'formInitializers'),
		token: optionalCredential(raw.token, 'token', true),
		refreshToken: optionalCredential(raw.refreshToken, 'refreshToken', true),
		onRefreshToken: typeof onRefreshToken === 'function' ? onRefreshToken : undefined,
		readyTimeoutMs: optionalPositiveNumber(
			raw.readyTimeoutMs ?? defaults?.readyTimeoutMs,
			'readyTimeoutMs',
			DEFAULTS.readyTimeoutMs
		),
		credentialTimeoutMs: optionalPositiveNumber(
			raw.credentialTimeoutMs ?? defaults?.credentialTimeoutMs,
			'credentialTimeoutMs',
			DEFAULTS.credentialTimeoutMs
		),
		onExisting
	};
}

/**
 * A frozen, secret-free snapshot for `instance.options`. Credential functions are kept by
 * reference; credential strings are omitted so a logged or serialised instance never carries
 * a token value.
 */
export function freezeOptions(resolved: ResolvedRenderOptions): Readonly<RenderOptions> {
	const out: RenderOptions = {
		tenantSlug: resolved.tenantSlug,
		portalId: resolved.portalId,
		treeId: resolved.treeId,
		mount: resolved.mount,
		readyTimeoutMs: resolved.readyTimeoutMs,
		credentialTimeoutMs: resolved.credentialTimeoutMs,
		onExisting: resolved.onExisting
	};
	if (resolved.filterTags) out.filterTags = Object.freeze([...resolved.filterTags]);
	if (resolved.categoryTags) out.categoryTags = Object.freeze([...resolved.categoryTags]);
	if (resolved.user) out.user = Object.freeze({ ...resolved.user });
	if (resolved.formInitializers)
		out.formInitializers = Object.freeze({ ...resolved.formInitializers });
	if (typeof resolved.token === 'function') out.token = resolved.token;
	if (typeof resolved.refreshToken === 'function') out.refreshToken = resolved.refreshToken;
	if (resolved.onRefreshToken !== undefined) out.onRefreshToken = resolved.onRefreshToken;
	return Object.freeze(out);
}

/** Keys a tree may override on its portal. `tenantSlug` and `portalId` are fixed by the portal. */
const SHARED_KEYS = [
	'filterTags',
	'categoryTags',
	'user',
	'formInitializers',
	'token',
	'refreshToken',
	'onRefreshToken',
	'readyTimeoutMs',
	'credentialTimeoutMs',
	'onExisting'
] as const;

/**
 * Validates the options of `client.portal()` and returns a private copy. Shared values get the
 * same type checks as `render()`, so a mistake fails at `portal()` time rather than at the
 * first tree. Timeout defaults are not applied here; `render()` applies them per tree.
 */
export function resolvePortalOptions(options: PortalOptions): PortalOptions {
	const scope = 'portal()';
	if (!isPlainObject(options)) {
		throw new HelpCenterError('INVALID_OPTIONS', `${scope} expects an options object.`);
	}
	const raw = options as Record<string, unknown>;
	const out: PortalOptions = {
		tenantSlug: requireNonEmptyString(raw.tenantSlug, 'tenantSlug', scope),
		portalId: requireNonEmptyString(raw.portalId, 'portalId', scope)
	};
	const filterTags = optionalStringArray(raw.filterTags, 'filterTags', scope);
	if (filterTags) out.filterTags = filterTags;
	const categoryTags = optionalStringArray(raw.categoryTags, 'categoryTags', scope);
	if (categoryTags) out.categoryTags = categoryTags;
	const user = optionalObject(raw.user, 'user', scope);
	if (user) out.user = user;
	const formInitializers = optionalObject(raw.formInitializers, 'formInitializers', scope);
	if (formInitializers) out.formInitializers = formInitializers;
	// Strings become providers here, so the portal object never holds a credential value that a
	// console.log or JSON.stringify of the portal could print. The loader sees the same wrapper
	// either way.
	const token = optionalCredential(raw.token, 'token', true, scope);
	if (token !== undefined) out.token = asProvider(token);
	const refreshToken = optionalCredential(raw.refreshToken, 'refreshToken', true, scope);
	if (refreshToken !== undefined) out.refreshToken = asProvider(refreshToken);
	const onRefreshToken = optionalCredential(raw.onRefreshToken, 'onRefreshToken', false, scope);
	if (typeof onRefreshToken === 'function') out.onRefreshToken = onRefreshToken;
	if (raw.readyTimeoutMs !== undefined) {
		out.readyTimeoutMs = optionalPositiveNumber(raw.readyTimeoutMs, 'readyTimeoutMs', 0, scope);
	}
	if (raw.credentialTimeoutMs !== undefined) {
		out.credentialTimeoutMs = optionalPositiveNumber(
			raw.credentialTimeoutMs,
			'credentialTimeoutMs',
			0,
			scope
		);
	}
	if (raw.onExisting !== undefined) {
		if (raw.onExisting !== 'throw' && raw.onExisting !== 'replace') {
			throw invalid('onExisting', `must be "throw" or "replace"`, scope);
		}
		out.onExisting = raw.onExisting;
	}
	return out;
}

export function asProvider(value: string | CredentialProvider): CredentialProvider {
	return typeof value === 'string' ? () => value : value;
}

/**
 * Builds the `render()` options for one tree: the portal's values first, then every tree value
 * that is not `undefined` on top. Arrays and objects are replaced, never merged. A tree may
 * repeat the portal's `tenantSlug` or `portalId` but not change them.
 */
export function mergeTreeOptions(portal: PortalOptions, tree: TreeRenderOptions): RenderOptions {
	const scope = 'portal.render()';
	if (!isPlainObject(tree)) {
		throw new HelpCenterError('INVALID_OPTIONS', `${scope} expects an options object.`);
	}
	const raw = tree as Record<string, unknown>;
	for (const key of ['tenantSlug', 'portalId'] as const) {
		if (raw[key] !== undefined && raw[key] !== portal[key]) {
			throw new HelpCenterError(
				'INVALID_OPTIONS',
				`${scope} cannot change "${key}"; this portal is bound to "${portal[key]}".`,
				{ hint: `Create another portal with client.portal() for a different ${key}.` }
			);
		}
	}
	// Built as a record because the shared keys are a union; the cast is the only one and the
	// result goes straight through resolveRenderOptions(), which re-checks every field.
	const out: Record<string, unknown> = {
		tenantSlug: portal.tenantSlug,
		portalId: portal.portalId,
		treeId: requireNonEmptyString(raw.treeId, 'treeId', scope),
		mount: raw.mount
	};
	for (const key of SHARED_KEYS) {
		const value = raw[key] !== undefined ? raw[key] : portal[key];
		if (value !== undefined) out[key] = value;
	}
	return out as unknown as RenderOptions;
}
