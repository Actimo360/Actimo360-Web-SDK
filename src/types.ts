import type { HelpCenterErrorCode } from './errors.js';

export type MaybePromise<T> = T | Promise<T>;

/** Returns a credential, or `null`/`undefined` for "none". May be async. */
export type CredentialProvider = () => MaybePromise<string | null | undefined>;

export type CredentialStep = 'token' | 'refreshToken' | 'onRefreshToken';

export interface LoaderLoadConfig {
	/** Reject `load()` if the script has not executed within this time. Default 10000. */
	timeoutMs?: number;
	/** Extra attempts after the first failure. Default 2. */
	retries?: number;
	/** Delay before the first retry; doubles each time. Default 500. */
	retryDelayMs?: number;
	/** CSP nonce written to the injected `<script>`. */
	nonce?: string;
}

export interface HelpCenterConfig {
	/** Absolute URL of the CRM's loader.js. Its origin becomes the CRM origin. */
	loaderUrl: string;
	loader?: LoaderLoadConfig;
	/** Defaults applied to every `render()` of this client. */
	defaults?: Pick<RenderOptions, 'readyTimeoutMs' | 'credentialTimeoutMs' | 'onExisting'>;
	/** Emit `console.debug` lines prefixed `[Actimo360]`. Never includes credential values. */
	debug?: boolean;
}

/** Open until the backend confirms a shape. */
export type HelpCenterUser = Record<string, unknown>;

export interface RenderOptions {
	tenantSlug: string;
	portalId: string;
	treeId: string;
	/** CSS selector or element. Resolved by the SDK; the element is passed to the loader. */
	mount: string | Element;

	filterTags?: readonly string[];
	categoryTags?: readonly string[];
	user?: HelpCenterUser;
	formInitializers?: Record<string, unknown>;

	/** A string is wrapped in a function, because the loader ignores string tokens. */
	token?: string | CredentialProvider;
	refreshToken?: string | CredentialProvider;
	onRefreshToken?: CredentialProvider;

	/** Emit `timeout` if no ready signal arrives within this time. Default 15000. */
	readyTimeoutMs?: number;
	/** Reject a credential call that has not settled within this time. Default 10000. */
	credentialTimeoutMs?: number;
	/** Behaviour when this client already has a live instance in the same container. Default `'throw'`. */
	onExisting?: 'throw' | 'replace';
}

/**
 * Options shared by every tree of one portal. `tenantSlug` and `portalId` are fixed for the
 * portal; everything else is a default that a tree's own `render()` options override key by key.
 */
export type PortalOptions = Omit<RenderOptions, 'treeId' | 'mount'>;

/** Options for one tree of a portal. Anything given here overrides the portal's defaults. */
export type TreeRenderOptions = Omit<RenderOptions, 'tenantSlug' | 'portalId'>;

/** Narrows `client.instances`. Every field that is given must match. */
export interface InstanceFilter {
	tenantSlug?: string;
	portalId?: string;
	treeId?: string;
	/** The resolved mount element. */
	container?: Element;
}

/** Second argument of the builder's `render()`: how to render, as opposed to what. */
export type BuilderRenderOptions = Pick<
	RenderOptions,
	'readyTimeoutMs' | 'credentialTimeoutMs' | 'onExisting'
>;

export type ClientState = 'idle' | 'loading' | 'loaded' | 'failed';
export type InstanceState = 'mounted' | 'ready' | 'timed-out' | 'destroyed';

export interface ReadyInfo {
	/** Milliseconds between the iframe being appended (or reloaded) and the ready signal. */
	readyAfterMs: number;
}

export interface InstanceEvents {
	ready: ReadyInfo;
	timeout: { waitedMs: number };
	'refresh-requested': Record<string, never>;
	'credential-resolved': { step: CredentialStep; durationMs: number; hasValue: boolean };
	'credential-error': { step: CredentialStep; error: unknown; timedOut: boolean };
	message: { type: string; data: unknown };
	destroyed: { reason: DestroyReason };
}

export type DestroyReason = 'destroy' | 'replace' | 'destroyAll';

export interface WaitForReadyOptions {
	/** Overrides the instance's `readyTimeoutMs` for this wait only. */
	timeoutMs?: number;
}

export interface HelpCenterInstance {
	readonly id: string;
	readonly iframe: HTMLIFrameElement;
	readonly container: Element;
	/** Frozen copy of the render options. Credential strings are omitted; functions are kept. */
	readonly options: Readonly<RenderOptions>;
	readonly state: InstanceState;
	on<K extends keyof InstanceEvents>(
		event: K,
		handler: (payload: InstanceEvents[K]) => void
	): () => void;
	once<K extends keyof InstanceEvents>(
		event: K,
		handler: (payload: InstanceEvents[K]) => void
	): () => void;
	/** Resolves on ready; rejects with `READY_TIMEOUT` or `INSTANCE_DESTROYED`. */
	waitForReady(options?: WaitForReadyOptions): Promise<ReadyInfo>;
	/** Reloads the iframe in place and re-arms the ready timer. Resolves once the reload is issued. */
	reload(): Promise<void>;
	/** Removes the iframe through the loader, detaches listeners and emits `destroyed`. Idempotent. */
	destroy(): void;
}

export interface HelpCenterClient {
	readonly state: ClientState;
	readonly instances: readonly HelpCenterInstance[];
	/** Injects the loader, or attaches to one already on the page. Idempotent while loading or loaded. */
	load(): Promise<void>;
	render(options: RenderOptions): Promise<HelpCenterInstance>;
	/** Live instances matching every given field, oldest first. No filter returns them all. */
	getInstances(filter?: InstanceFilter): readonly HelpCenterInstance[];
	/**
	 * A handle bound to one tenant and portal, for rendering several trees that share defaults
	 * such as credentials and tags. Safe to call at module scope and on the server: it validates
	 * and copies the options and touches nothing else.
	 */
	portal(options: PortalOptions): HelpCenterPortal;
	/**
	 * Starts a chain for one tree: `getHelpCenter(…).withUser(…).render('#help')`. Each call
	 * returns a new, independent builder. Safe at module scope and on the server. Throws
	 * `INVALID_OPTIONS` for an empty id.
	 */
	getHelpCenter(tenantSlug: string, portalId: string, treeId: string): HelpCenterBuilder;
	/** Destroys every live instance and cancels renders still waiting for the loader. */
	destroyAll(): void;
}

/**
 * One tenant and portal, many trees. Each `render()` creates an independent loader instance
 * with its own iframe, id, events, timers and credential calls; nothing is shared at runtime
 * except the option values the portal was created with.
 */
export interface HelpCenterPortal {
	readonly tenantSlug: string;
	readonly portalId: string;
	/** Live instances of this tenant and portal, however they were rendered, oldest first. */
	readonly instances: readonly HelpCenterInstance[];
	/**
	 * Renders one tree of this portal. Rejects with `INVALID_OPTIONS` if the options carry a
	 * different `tenantSlug` or `portalId`; otherwise behaves exactly like `client.render()`.
	 */
	render(options: TreeRenderOptions): Promise<HelpCenterInstance>;
	/** Live instances of one tree of this portal, oldest first. */
	getInstances(treeId: string): readonly HelpCenterInstance[];
	/** The oldest live instance of one tree of this portal, or `undefined`. */
	getInstance(treeId: string): HelpCenterInstance | undefined;
	/** Destroys this portal's live instances (reason `destroyAll`) and cancels its pending renders. */
	destroyAll(): void;
}

/**
 * Fluent form of `client.render()`. Every `with…()` changes this builder and returns it, so
 * calls chain in any order. A wrong argument throws `INVALID_OPTIONS` at the call that made the
 * mistake. Nothing touches the page until `render()`.
 */
export interface HelpCenterBuilder {
	/** Shows only tree nodes with these tags. Repeated calls add tags. Sets `filterTags`. */
	withFilterTags(...tags: string[]): this;
	/** Tags for tickets created from the Help Center. Repeated calls add tags. Sets `categoryTags`. */
	withTicketTags(...tags: string[]): this;
	/** Switches the embed to the authenticated view. The last call wins. */
	withUser(user: HelpCenterUser): this;
	/** Prefill values for embedded forms. The last call wins. */
	withFormInitializers(values: Record<string, unknown>): this;
	/**
	 * A fixed access token. The same value is sent again after a reload; prefer
	 * `withTokenAsync()` when tokens expire. Whichever of the two is called last wins.
	 */
	withToken(token: string): this;
	/** Called each time the embed reports ready, so it can return the current access token. */
	withTokenAsync(provider: CredentialProvider): this;
	/** A fixed refresh token. The last of this and `withRefreshTokenAsync()` wins. */
	withRefreshToken(refreshToken: string): this;
	/** Called each time the embed reports ready to get the refresh token. */
	withRefreshTokenAsync(provider: CredentialProvider): this;
	/** Called when the embed asks for a new access token. Returns it synchronously. */
	withOnRefreshToken(handler: () => string | null | undefined): this;
	/** Called when the embed asks for a new access token. May return a promise. */
	withOnRefreshTokenAsync(handler: CredentialProvider): this;
	/**
	 * Ends the chain. Same behaviour and errors as `client.render()`. The builder can render
	 * again; later changes to it do not affect instances already rendered.
	 */
	render(mount: string | Element, options?: BuilderRenderOptions): Promise<HelpCenterInstance>;
}

export type { HelpCenterErrorCode };
