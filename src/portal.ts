import { mergeTreeOptions } from './options.js';
import type {
	HelpCenterInstance,
	HelpCenterPortal,
	InstanceFilter,
	PortalOptions,
	RenderOptions,
	TreeRenderOptions
} from './types.js';

/** The slice of the client a portal needs. Keeps the portal free of loader and DOM concerns. */
export interface PortalBridge {
	render(options: RenderOptions): Promise<HelpCenterInstance>;
	getInstances(filter: InstanceFilter): readonly HelpCenterInstance[];
	/** Destroys live instances and cancels pending renders that match the filter. */
	destroyMatching(filter: InstanceFilter): void;
}

/**
 * A thin, stateless view over the client for one tenant and portal. It owns no instances: every
 * tree rendered through it is an ordinary client instance, so `client.instances` and
 * `client.destroyAll()` keep working, and a tree rendered directly with `client.render()` for
 * the same tenant and portal is visible here too.
 */
export class HelpCenterPortalImpl implements HelpCenterPortal {
	readonly tenantSlug: string;
	readonly portalId: string;
	private readonly defaults: PortalOptions;
	private readonly bridge: PortalBridge;

	/** `defaults` must already be validated and copied by `resolvePortalOptions`. */
	constructor(bridge: PortalBridge, defaults: PortalOptions) {
		this.bridge = bridge;
		this.defaults = defaults;
		this.tenantSlug = defaults.tenantSlug;
		this.portalId = defaults.portalId;
	}

	get instances(): readonly HelpCenterInstance[] {
		return this.bridge.getInstances(this.filter());
	}

	render(options: TreeRenderOptions): Promise<HelpCenterInstance> {
		let merged: RenderOptions;
		try {
			merged = mergeTreeOptions(this.defaults, options);
		} catch (error) {
			return Promise.reject(error instanceof Error ? error : new Error(String(error)));
		}
		return this.bridge.render(merged);
	}

	getInstances(treeId: string): readonly HelpCenterInstance[] {
		return this.bridge.getInstances(this.filter(treeId));
	}

	getInstance(treeId: string): HelpCenterInstance | undefined {
		return this.getInstances(treeId)[0];
	}

	destroyAll(): void {
		this.bridge.destroyMatching(this.filter());
	}

	private filter(treeId?: string): InstanceFilter {
		const filter: InstanceFilter = { tenantSlug: this.tenantSlug, portalId: this.portalId };
		if (treeId !== undefined) filter.treeId = treeId;
		return filter;
	}
}
