/**
 * Values fixed by the loader's protocol. None of these are tenant, portal or tree identifiers,
 * and none are URLs: the loader URL always comes from configuration.
 */

/** The loader finds its own tag by this id and derives the CRM origin from the tag's src. */
export const LOADER_SCRIPT_ID = 'hc-loader-script';

/** Name of the global function the loader installs on `window`. */
export const LOADER_GLOBAL_NAME = 'HelpCenter';

/** Query parameter the loader writes into the iframe src. */
export const INSTANCE_ID_PARAM = 'instanceId';

/** Message types the embed posts to the host window. */
export const MESSAGE_EMBED_READY = 'HC_EMBED_READY';
export const MESSAGE_TOKEN_REFRESH_REQUEST = 'HC_TOKEN_REFRESH_REQUEST';

export const LOG_PREFIX = '[Actimo360]';

export const DEFAULTS = {
	loaderTimeoutMs: 10_000,
	loaderRetries: 2,
	loaderRetryDelayMs: 500,
	/** Matches the loader's own READY_TIMEOUT_MS so SDK events and CRM beacons agree. */
	readyTimeoutMs: 15_000,
	credentialTimeoutMs: 10_000,
	onExisting: 'throw'
} as const;
