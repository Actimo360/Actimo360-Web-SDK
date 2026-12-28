import { DEFAULTS, INSTANCE_ID_PARAM, LOG_PREFIX } from './constants.js';
import { HelpCenterBuilderImpl } from './builder.js';
import { wrapCredential } from './credentials.js';
import { Emitter } from './emitter.js';
import {
	getBrowserEnv,
	getLoaderGlobal,
	isElement,
	isPlainObject,
	type BrowserEnv
} from './env.js';
import { HelpCenterError, ssrError } from './errors.js';
import { HelpCenterInstanceImpl } from './instance.js';
import { ScriptLoader } from './loader.js';
import {
	freezeOptions,
	resolvePortalOptions,
	resolveRenderOptions,
	type ResolvedRenderOptions
} from './options.js';
import { HelpCenterPortalImpl } from './portal.js';
import type {
	ClientState,
	HelpCenterBuilder,
	HelpCenterClient,
	HelpCenterConfig,
	HelpCenterInstance,
	HelpCenterPortal,
	InstanceEvents,
	InstanceFilter,
	PortalOptions
} from './types.js';

/**
 * Creates a client bound to one loader URL. Safe to call on the server and at module scope:
 * it stores configuration and touches nothing else until `load()` or `render()`.
 */
export function createHelpCenter(config: HelpCenterConfig): HelpCenterClient {
	return createClient(config, 'createHelpCenter()');
}

/**
 * Starting point of the fluent style:
 * `initActimo360({ loaderUrl }).getHelpCenter(tenantSlug, portalId, treeId)…render('#help')`.
 * Returns the same client as `createHelpCenter()`, so both styles can be mixed.
 */
export function initActimo360(config: HelpCenterConfig): HelpCenterClient {
	return createClient(config, 'initActimo360()');
}

function createClient(config: HelpCenterConfig, scope: string): HelpCenterClient {
	if (
		!isPlainObject(config) ||
		typeof config.loaderUrl !== 'string' ||
		config.loaderUrl.length === 0
	) {
		throw new HelpCenterError('INVALID_CONFIG', `${scope} needs a loaderUrl string.`, {
			hint: 'Pass the absolute URL of the CRM loader script, for example from an environment variable.'
		});
	}
	validateLoaderConfig(config.loader);
	return new HelpCenterClientImpl(config);
}

function validateLoaderConfig(loader: HelpCenterConfig['loader']): void {
	if (loader === undefined) return;
	if (!isPlainObject(loader)) {
		throw new HelpCenterError('INVALID_CONFIG', 'config.loader must be an object.');
	}
	const check = (key: string, ok: (value: number) => boolean): void => {
		const value = loader[key];
		if (
			value !== undefined &&
			(typeof value !== 'number' || !Number.isFinite(value) || !ok(value))
		) {
			throw new HelpCenterError(
				'INVALID_CONFIG',
				`config.loader.${key} must be a finite number in range.`
			);
		}
	};
	check('timeoutMs', (v) => v > 0);
	check('retries', (v) => Number.isInteger(v) && v >= 0);
	check('retryDelayMs', (v) => v >= 0);
	if (loader.nonce !== undefined && typeof loader.nonce !== 'string') {
		throw new HelpCenterError('INVALID_CONFIG', 'config.loader.nonce must be a string.');
	}
}

class HelpCenterClientImpl implements HelpCenterClient {
	private readonly config: HelpCenterConfig;
	private readonly loader: ScriptLoader;
	private readonly live: HelpCenterInstanceImpl[] = [];
	private readonly pending = new Map<Element, PendingRender>();
	/** Renders waiting for a container that another render holds. Cancelled by destroyAll(). */
	private readonly waiters = new Set<Waiter>();
	private messageListener: ((event: MessageEvent) => void) | null = null;
	private listenerWindow: Window | null = null;

	constructor(config: HelpCenterConfig) {
		this.config = config;
		this.loader = new ScriptLoader({
			loaderUrl: config.loaderUrl,
			timeoutMs: config.loader?.timeoutMs ?? DEFAULTS.loaderTimeoutMs,
			retries: config.loader?.retries ?? DEFAULTS.loaderRetries,
			retryDelayMs: config.loader?.retryDelayMs ?? DEFAULTS.loaderRetryDelayMs,
			nonce: config.loader?.nonce,
			debug: (message) => {
				this.debug(message);
			}
		});
	}

	get state(): ClientState {
		return this.loader.state;
	}

	get instances(): readonly HelpCenterInstance[] {
		return Object.freeze([...this.live]);
	}

	getInstances(filter: InstanceFilter = {}): readonly HelpCenterInstance[] {
		validateFilter(filter);
		return Object.freeze(this.live.filter((instance) => matchesFilter(instance, filter)));
	}

	portal(options: PortalOptions): HelpCenterPortal {
		return new HelpCenterPortalImpl(
			{
				render: (merged) => this.render(merged),
				getInstances: (filter) => this.getInstances(filter),
				destroyMatching: (filter) => {
					this.destroyMatching(filter);
				}
			},
			resolvePortalOptions(options)
		);
	}

	getHelpCenter(tenantSlug: string, portalId: string, treeId: string): HelpCenterBuilder {
		return new HelpCenterBuilderImpl(
			(options) => this.render(options),
			tenantSlug,
			portalId,
			treeId
		);
	}

	load(): Promise<void> {
		return this.loader.load();
	}

	async render(options: Parameters<HelpCenterClient['render']>[0]): Promise<HelpCenterInstance> {
		const env = getBrowserEnv();
		if (!env) throw ssrError('render()');

		const resolved = resolveRenderOptions(options, this.config.defaults);
		const container = resolveMount(env, resolved.mount);
		const ticket = await this.acquire(container, resolved);
		try {
			return await this.mount(env, resolved, container, ticket);
		} finally {
			ticket.release();
		}
	}

	destroyAll(): void {
		for (const pending of this.pending.values()) pending.cancelled = true;
		for (const waiter of this.waiters) waiter.cancelled = true;
		for (const instance of [...this.live]) instance.destroyWith('destroyAll');
	}

	/** `destroyAll()` limited to one portal: its live instances and its renders still waiting. */
	private destroyMatching(filter: InstanceFilter): void {
		for (const pending of this.pending.values()) {
			if (matchesFilter(pending, filter)) pending.cancelled = true;
		}
		for (const waiter of this.waiters) {
			if (matchesFilter(waiter, filter)) waiter.cancelled = true;
		}
		for (const instance of this.live.filter((candidate) => matchesFilter(candidate, filter))) {
			instance.destroyWith('destroyAll');
		}
	}

	/**
	 * Reserves the container for one render at a time. The fast path (nothing pending, nothing
	 * mounted) is synchronous, so two render() calls issued back to back cannot both pass.
	 */
	private async acquire(
		container: Element,
		resolved: ResolvedRenderOptions
	): Promise<PendingRender> {
		const onExisting = resolved.onExisting;
		for (;;) {
			const pending = this.pending.get(container);
			if (pending) {
				// A cancelled render is about to unwind; wait for it instead of failing the caller.
				if (onExisting === 'throw' && !pending.cancelled) throw alreadyMounted();
				const waiter: Waiter = { container, options: resolved, cancelled: false };
				this.waiters.add(waiter);
				try {
					await pending.gate;
				} finally {
					this.waiters.delete(waiter);
				}
				if (waiter.cancelled) {
					throw new HelpCenterError(
						'INSTANCE_DESTROYED',
						'render() was cancelled by destroyAll() while waiting for its container.'
					);
				}
				continue;
			}
			const existing = this.live.find((instance) => instance.container === container);
			if (existing) {
				if (onExisting === 'throw') throw alreadyMounted();
				existing.destroyWith('replace');
			}
			let resolveGate: () => void = () => undefined;
			const gate = new Promise<void>((resolve) => {
				resolveGate = resolve;
			});
			const ticket: PendingRender = {
				gate,
				cancelled: false,
				container,
				options: resolved,
				release: () => {
					if (this.pending.get(container) === ticket) this.pending.delete(container);
					resolveGate();
				}
			};
			this.pending.set(container, ticket);
			return ticket;
		}
	}

	private async mount(
		env: BrowserEnv,
		resolved: ResolvedRenderOptions,
		container: Element,
		ticket: PendingRender
	): Promise<HelpCenterInstance> {
		await this.loader.load();
		if (ticket.cancelled) {
			throw new HelpCenterError(
				'INSTANCE_DESTROYED',
				'render() was cancelled by destroyAll() before the loader finished loading.'
			);
		}
		const loader = getLoaderGlobal(env.window);
		if (!loader) {
			throw new HelpCenterError(
				'LOADER_INCOMPATIBLE',
				'window.HelpCenter is not available after load.'
			);
		}

		const emitter = new Emitter<InstanceEvents>((event, error) => {
			// A host bug must not vanish silently, so this is not gated on debug.
			console.error(LOG_PREFIX, `handler for "${event}" threw:`, error);
		});
		const loaderOptions = this.buildLoaderOptions(resolved, container, emitter);

		const before = new Set(container.querySelectorAll('iframe'));
		try {
			loader('render', loaderOptions);
		} catch (error) {
			throw new HelpCenterError('RENDER_FAILED', 'The loader threw while rendering.', {
				cause: error
			});
		}
		const added = Array.from(container.querySelectorAll('iframe')).filter(
			(frame) => !before.has(frame)
		);
		const iframe = added[0];
		if (!iframe) {
			throw new HelpCenterError('RENDER_FAILED', 'The loader did not append an iframe.', {
				hint: 'The loader logs its reason to the console, for example a rejected option.'
			});
		}

		const id = readInstanceId(iframe);
		if (id === null) {
			iframe.remove();
			throw new HelpCenterError(
				'LOADER_INCOMPATIBLE',
				`The appended iframe has no "${INSTANCE_ID_PARAM}" query parameter; this loader version is not supported.`
			);
		}

		const instance = new HelpCenterInstanceImpl({
			id,
			iframe,
			container,
			options: freezeOptions(resolved),
			readyTimeoutMs: resolved.readyTimeoutMs,
			emitter,
			getLoader: () => getLoaderGlobal(env.window),
			onDestroyed: (done) => {
				this.forget(done);
			},
			debug: (message) => {
				this.debug(message);
			}
		});
		this.live.push(instance);
		this.ensureListener(env.window);
		this.debug(`rendered ${id} for tree ${resolved.treeId}`);
		return instance;
	}

	private buildLoaderOptions(
		resolved: ResolvedRenderOptions,
		container: Element,
		emitter: Emitter<InstanceEvents>
	): Record<string, unknown> {
		// A fresh object: the loader keeps a reference to what it receives, so the host's own
		// options object must never be handed over.
		const out: Record<string, unknown> = {
			tenantSlug: resolved.tenantSlug,
			portalId: resolved.portalId,
			treeId: resolved.treeId,
			mount: container
		};
		if (resolved.filterTags) out.filterTags = [...resolved.filterTags];
		if (resolved.categoryTags) out.categoryTags = [...resolved.categoryTags];
		if (resolved.user) out.user = { ...resolved.user };
		if (resolved.formInitializers) out.formInitializers = { ...resolved.formInitializers };

		const timeout = resolved.credentialTimeoutMs;
		const token = wrapCredential('token', resolved.token, timeout, emitter);
		const refreshToken = wrapCredential('refreshToken', resolved.refreshToken, timeout, emitter);
		const onRefreshToken = wrapCredential(
			'onRefreshToken',
			resolved.onRefreshToken,
			timeout,
			emitter
		);
		if (token) out.token = token;
		if (refreshToken) out.refreshToken = refreshToken;
		if (onRefreshToken) out.onRefreshToken = onRefreshToken;
		return out;
	}

	private ensureListener(win: Window): void {
		if (this.messageListener) return;
		const crmOrigin = this.loader.crmOrigin;
		const listener = (event: MessageEvent): void => {
			if (event.origin !== crmOrigin) return;
			const data: unknown = event.data;
			if (!isPlainObject(data)) return;
			const type = data.type;
			const instanceId = data.instanceId;
			if (typeof type !== 'string' || typeof instanceId !== 'string') return;
			const instance = this.live.find((candidate) => candidate.id === instanceId);
			if (!instance) return;
			if (event.source !== instance.iframe.contentWindow) return;
			instance.handleMessage(type, data);
		};
		win.addEventListener('message', listener);
		this.messageListener = listener;
		this.listenerWindow = win;
	}

	private forget(instance: HelpCenterInstanceImpl): void {
		const index = this.live.indexOf(instance);
		if (index !== -1) this.live.splice(index, 1);
		if (this.live.length === 0 && this.messageListener && this.listenerWindow) {
			this.listenerWindow.removeEventListener('message', this.messageListener);
			this.messageListener = null;
			this.listenerWindow = null;
			this.debug('message listener removed; no live instances');
		}
	}

	private debug(message: string): void {
		if (this.config.debug === true) {
			console.debug(LOG_PREFIX, message);
		}
	}
}

interface PendingRender {
	gate: Promise<void>;
	cancelled: boolean;
	container: Element;
	options: Pick<ResolvedRenderOptions, 'tenantSlug' | 'portalId' | 'treeId'>;
	release: () => void;
}

/** Shape shared by live instances, pending renders and waiters, so one filter serves all. */
interface Filterable {
	container: Element;
	options: Pick<ResolvedRenderOptions, 'tenantSlug' | 'portalId' | 'treeId'>;
}

interface Waiter extends Filterable {
	cancelled: boolean;
}

function matchesFilter(candidate: Filterable, filter: InstanceFilter): boolean {
	return (
		(filter.tenantSlug === undefined || candidate.options.tenantSlug === filter.tenantSlug) &&
		(filter.portalId === undefined || candidate.options.portalId === filter.portalId) &&
		(filter.treeId === undefined || candidate.options.treeId === filter.treeId) &&
		(filter.container === undefined || candidate.container === filter.container)
	);
}

function validateFilter(filter: InstanceFilter): void {
	if (!isPlainObject(filter)) {
		throw new HelpCenterError('INVALID_OPTIONS', 'getInstances() expects a filter object.');
	}
	for (const key of ['tenantSlug', 'portalId', 'treeId'] as const) {
		const value = filter[key];
		if (value !== undefined && typeof value !== 'string') {
			throw new HelpCenterError(
				'INVALID_OPTIONS',
				`getInstances() filter "${key}" must be a string.`
			);
		}
	}
	if (filter.container !== undefined && !isElement(filter.container)) {
		throw new HelpCenterError(
			'INVALID_OPTIONS',
			'getInstances() filter "container" must be an Element.'
		);
	}
}

function resolveMount(env: BrowserEnv, mount: string | Element): Element {
	if (typeof mount !== 'string') return mount;
	let element: Element | null;
	try {
		element = env.document.querySelector(mount);
	} catch (error) {
		throw new HelpCenterError(
			'INVALID_OPTIONS',
			`render() option "mount" is not a valid selector: ${mount}`,
			{
				cause: error
			}
		);
	}
	if (!element) {
		throw new HelpCenterError(
			'MOUNT_NOT_FOUND',
			`No element matches the mount selector "${mount}".`,
			{
				hint: 'Render after the element exists, for example in a mount effect.'
			}
		);
	}
	return element;
}

function readInstanceId(iframe: HTMLIFrameElement): string | null {
	const src = iframe.getAttribute('src');
	if (src === null) return null;
	try {
		const id = new URL(src, 'http://placeholder.invalid').searchParams.get(INSTANCE_ID_PARAM);
		return id !== null && id.length > 0 ? id : null;
	} catch {
		return null;
	}
}

function alreadyMounted(): HelpCenterError {
	return new HelpCenterError(
		'ALREADY_MOUNTED',
		'This client already has a Help Center in that container.',
		{
			hint: 'Destroy the existing instance first, or pass onExisting: "replace".'
		}
	);
}
