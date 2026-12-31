import { isPlainObject } from './browser';
import { SERVER_ORIGINS } from './constants';
import { HelpCenterError } from './errors';

/**
 * The checked options of the `Actimo360` constructor.
 *
 * @internal
 */
export interface ServerConfig {
	/** The origin of the Help Center server that `env` names. */
	serverOrigin: string;

	/** Whether to log to `console.debug`. */
	debug: boolean;
}

/**
 * Checks the options of the `Actimo360` constructor.
 *
 * @param options - What the app gave. Not trusted to match its type.
 * @returns The checked options.
 * @throws `HelpCenterError` with the code `INVALID_CONFIG`.
 *
 * @internal
 */
export function resolveServerConfig(options: unknown = {}): ServerConfig {
	if (!isPlainObject(options)) {
		throw new HelpCenterError('INVALID_CONFIG', 'new Actimo360() takes an options object.', {
			hint: 'For example new Actimo360(), or new Actimo360({ env: "dev" }) for the test server.'
		});
	}
	// `prod` when nothing is chosen, so nobody releases an app on the test server by forgetting it.
	const { env = 'prod', debug = false } = options;
	if (env !== 'prod' && env !== 'dev') {
		throw new HelpCenterError('INVALID_CONFIG', 'Option "env" must be "prod" or "dev".', {
			hint: 'Leave "env" out to use the live server.'
		});
	}
	if (typeof debug !== 'boolean') {
		throw new HelpCenterError('INVALID_CONFIG', 'Option "debug" must be true or false.');
	}
	return { serverOrigin: SERVER_ORIGINS[env], debug };
}
