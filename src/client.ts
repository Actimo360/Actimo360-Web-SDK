import { getBrowserEnv } from './browser';
import { resolveServerConfig, type ServerConfig } from './config';
import { HelpCenterImpl } from './help-center';
import type { Actimo360Options, HelpCenter, HelpCenterIds } from './types';
import { validateIds } from './validate';

/**
 * Every Help Center on this page that was not destroyed.
 *
 * @remarks
 * Shared by all `Actimo360` objects, so another file that asks for the same ids continues with
 * the existing Help Center. Never used on a server, where it would be shared between the
 * requests of different people.
 */
const helpCentersOnPage = new Map<string, HelpCenterImpl>();

/**
 * The entry point of the SDK.
 *
 * @remarks
 * Safe to create on a server and at module scope: it stores its options and touches nothing
 * else.
 *
 * @example
 * The live server:
 * ```ts
 * const helpCenter = new Actimo360()
 *   .helpCenter({ tenantSlug, portalId, treeId })
 *   .user({ email: 'alex@example.com' })
 *   .mount('#help-center-portal')
 *   .render();
 * ```
 *
 * @example
 * The test server:
 * ```ts
 * const actimo360 = new Actimo360({ env: 'dev' });
 * ```
 */
export class Actimo360 {
	private readonly serverConfig: ServerConfig;

	/**
	 * @param options - Which server to use, and other settings. All are optional.
	 * @throws `HelpCenterError` with the code `INVALID_CONFIG` when an option is wrong.
	 */
	constructor(options?: Actimo360Options) {
		this.serverConfig = resolveServerConfig(options);
	}

	/**
	 * Gives the Help Center for these ids.
	 *
	 * @remarks
	 * The same ids always give the same Help Center, with the settings it already has. Different
	 * ids give a separate one with its own user, tags, tokens and place on the screen.
	 *
	 * @param ids - Which Help Center to give.
	 * @returns The existing Help Center, or a new one.
	 * @throws `HelpCenterError` with the code `INVALID_OPTIONS` when an id is missing.
	 */
	helpCenter(ids: HelpCenterIds): HelpCenter {
		const checkedIds = validateIds(ids);
		// Server rendering: a list here would be shared between the requests of different people.
		if (getBrowserEnv() === null) return new HelpCenterImpl(checkedIds, this.serverConfig);

		const key = helpCenterKey(this.serverConfig.serverOrigin, checkedIds);
		const existing = helpCentersOnPage.get(key);
		if (existing) return existing;

		const created = new HelpCenterImpl(checkedIds, this.serverConfig).on('destroy', () => {
			helpCentersOnPage.delete(key);
		});
		helpCentersOnPage.set(key, created);
		return created;
	}
}

/**
 * Gives the key that makes two `helpCenter()` calls mean the same Help Center.
 */
function helpCenterKey(serverOrigin: string, ids: HelpCenterIds): string {
	return JSON.stringify([serverOrigin, ids.tenantSlug, ids.portalId, ids.treeId]);
}
