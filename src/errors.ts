/**
 * Every code the SDK can raise.
 *
 * @internal
 */
export const HELP_CENTER_ERROR_CODES = [
	'SSR_UNAVAILABLE',
	'INVALID_CONFIG',
	'INVALID_OPTIONS',
	'MOUNT_NOT_FOUND',
	'CREDENTIAL_FAILED',
	'INSTANCE_DESTROYED'
] as const;

/**
 * What went wrong. Stable between releases, unlike the message.
 */
export type HelpCenterErrorCode = (typeof HELP_CENTER_ERROR_CODES)[number];

/**
 * Extra details of a `HelpCenterError`.
 */
export interface HelpCenterErrorOptions {
	/** What to do next, written for a developer. */
	hint?: string;

	/** The original error, when there is one. */
	cause?: unknown;
}

/**
 * Every error the SDK raises, whether thrown or delivered through the `error` event.
 *
 * @remarks
 * Check `code`, not the message, which may change between patch releases. Messages and hints
 * never contain token values.
 */
export class HelpCenterError extends Error {
	/** Always `HelpCenterError`. */
	override readonly name = 'HelpCenterError' as const;

	/** What went wrong. */
	readonly code: HelpCenterErrorCode;

	/** What to do next, when the SDK can tell. */
	readonly hint: string | undefined;

	/**
	 * @param code - What went wrong.
	 * @param message - The explanation for a developer.
	 * @param options - The hint and the original error.
	 */
	constructor(code: HelpCenterErrorCode, message: string, options: HelpCenterErrorOptions = {}) {
		super(message, options.cause === undefined ? undefined : { cause: options.cause });
		this.code = code;
		this.hint = options.hint;
	}
}

/**
 * Tells whether a value is a `HelpCenterError`.
 *
 * @remarks
 * Unlike `instanceof`, it also recognises errors from another copy of this package, for example
 * when an app bundles the ESM build and a dependency loads the CommonJS build.
 *
 * @param value - Anything, such as what a `catch` block received.
 * @param code - Only accept this code.
 * @returns `true` when it is a `HelpCenterError`, with that code if one was given.
 */
export function isHelpCenterError(
	value: unknown,
	code?: HelpCenterErrorCode
): value is HelpCenterError {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as { name?: unknown; code?: unknown };
	if (candidate.name !== 'HelpCenterError' || typeof candidate.code !== 'string') return false;
	return code === undefined || candidate.code === code;
}
