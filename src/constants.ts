/**
 * Starts every line the SDK writes to the console.
 *
 * @internal
 */
export const LOG_PREFIX = '[Actimo360]';

/**
 * The Help Center server of each `env`: `prod` is the live server, `dev` the test server.
 *
 * @remarks
 * The only server addresses in the package. An app chooses one with `env` and never types an
 * address.
 *
 * @internal
 */
export const SERVER_ORIGINS = {
	prod: 'https://dash.actimo360.com',
	dev: 'https://d-dash.actbee.xyz'
} as const;

/**
 * The path of the Help Center page. The full address is
 * `{server}/embed/{tenantSlug}/{portalId}/{treeId}`.
 *
 * @internal
 */
export const EMBED_PATH = '/embed';
