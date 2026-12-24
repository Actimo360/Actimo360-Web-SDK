/** Every code the SDK can raise. Internal; the public surface is the `HelpCenterErrorCode` type. */
export const HELP_CENTER_ERROR_CODES = [
	'SSR_UNAVAILABLE',
	'INVALID_CONFIG',
	'INVALID_OPTIONS',
	'MOUNT_NOT_FOUND',
	'ALREADY_MOUNTED',
	'LOADER_LOAD_FAILED',
	'LOADER_TIMEOUT',
	'LOADER_CONFLICT',
	'LOADER_INCOMPATIBLE',
	'RENDER_FAILED',
	'READY_TIMEOUT',
	'INSTANCE_DESTROYED',
	'CREDENTIAL_TIMEOUT'
] as const;

export type HelpCenterErrorCode = (typeof HELP_CENTER_ERROR_CODES)[number];

export interface HelpCenterErrorOptions {
	/** Human-readable next step. */
	hint?: string;
	cause?: unknown;
}

/**
 * Every error the SDK raises. Check `code` rather than the message, which may change between
 * patch releases. Messages and hints never contain credential values.
 */
export class HelpCenterError extends Error {
	override readonly name = 'HelpCenterError' as const;
	readonly code: HelpCenterErrorCode;
	readonly hint: string | undefined;

	constructor(code: HelpCenterErrorCode, message: string, options: HelpCenterErrorOptions = {}) {
		super(message, options.cause === undefined ? undefined : { cause: options.cause });
		this.code = code;
		this.hint = options.hint;
		Object.setPrototypeOf(this, new.target.prototype);
	}
}

/**
 * Type guard that also recognises errors from another copy of this package, for example when
 * an app bundles the ESM build and a dependency loads the CommonJS build.
 */
export function isHelpCenterError(
	value: unknown,
	code?: HelpCenterErrorCode
): value is HelpCenterError {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as { name?: unknown; code?: unknown };
	const matches =
		value instanceof HelpCenterError ||
		(candidate.name === 'HelpCenterError' && typeof candidate.code === 'string');
	return matches && (code === undefined || candidate.code === code);
}

export function ssrError(operation: string): HelpCenterError {
	return new HelpCenterError(
		'SSR_UNAVAILABLE',
		`${operation} needs a browser environment with window, document and postMessage.`,
		{ hint: 'Call this from client-side code, for example inside a mount effect.' }
	);
}
