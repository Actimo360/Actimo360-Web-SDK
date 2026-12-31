import { EMBED_PATH, LOG_PREFIX } from './constants';
import { getBrowserEnv, isPlainObject, type BrowserEnv } from './browser';
import type { ServerConfig } from './config';
import { HelpCenterError } from './errors';
import {
	HC_EMBED_READY,
	HC_SET_CONTEXT,
	HC_TOKEN_REFRESH_FAILED,
	HC_TOKEN_REFRESH_REQUEST,
	HC_TOKEN_REFRESH_RESPONSE,
	NO_REFRESH_HANDLER,
	RENEWAL_REJECTED,
	type OutgoingMessage
} from './protocol';
import type {
	HelpCenter,
	HelpCenterEvents,
	HelpCenterIds,
	HelpCenterState,
	User,
	TokenProvider
} from './types';
import {
	validateCredential,
	validateFormInitializers,
	validateHandler,
	validateListener,
	validatePlace,
	validateTags,
	validateUser
} from './validate';

/**
 * One page load of the Help Center. A reload makes a new one.
 */
interface Frame {
	iframe: HTMLIFrameElement;
	container: Element;
	env: BrowserEnv;
	/** New for every page load, so messages from an earlier one are ignored. */
	instanceId: string;
	/** The settings that were in the page's address when it was loaded. */
	addressSettings: string;
	ready: boolean;
	startedAt: number;
	listener: (event: MessageEvent) => void;
}

/**
 * The app's listeners for each event.
 */
type Listeners = {
	[K in keyof HelpCenterEvents]: Set<(payload: HelpCenterEvents[K]) => void>;
};

/**
 * Which of the app's token functions is meant.
 */
type CredentialStep = 'token' | 'refreshToken' | 'onRefreshToken';

const IFRAME_STYLE = [
	'width:100%',
	'height:100%',
	'border:0',
	'display:block',
	'margin:0',
	'padding:0'
]
	.map((rule) => `${rule} !important`)
	.join(';');

let instanceCounter = 0;

/**
 * The Help Center behind the public `HelpCenter` interface, where the public functions are
 * documented.
 *
 * @internal
 */
export class HelpCenterImpl implements HelpCenter {
	readonly tenantSlug: string;
	readonly portalId: string;
	readonly treeId: string;

	private readonly serverConfig: ServerConfig;
	private readonly listeners: Listeners = {
		ready: new Set(),
		error: new Set(),
		destroy: new Set()
	};

	private currentUser: User | null = null;
	private categoryTags: readonly string[] = [];
	private filterTags: readonly string[] = [];
	private tokenSource: string | TokenProvider | null = null;
	private refreshTokenSource: string | TokenProvider | null = null;
	private refreshHandler: TokenProvider | null = null;
	private formValues: Record<string, unknown> = {};

	private place: string | Element | null = null;
	private renderRequested = false;
	private frame: Frame | null = null;
	private destroyed = false;

	/** Goes up whenever a newer context must win, so a slower, older one is thrown away. */
	private contextVersion = 0;

	/** The version being prepared right now, or 0. */
	private preparingContext = 0;

	/** The `onRefreshToken` call the page is waiting for. Its answer is ignored once replaced. */
	private renewal: object | null = null;

	/** Whether `applyUpdate()` is already waiting to run. */
	private updateQueued = false;

	/**
	 * @param ids - The checked ids.
	 * @param serverConfig - The checked options of the `Actimo360` constructor.
	 */
	constructor(ids: HelpCenterIds, serverConfig: ServerConfig) {
		this.tenantSlug = ids.tenantSlug;
		this.portalId = ids.portalId;
		this.treeId = ids.treeId;
		this.serverConfig = serverConfig;
	}

	get state(): HelpCenterState {
		if (this.destroyed) return 'destroyed';
		if (!this.frame) return 'idle';
		return this.frame.ready ? 'ready' : 'loading';
	}

	user(details: User | null): this {
		this.assertAlive('user()');
		const next = validateUser(details);
		const previous = this.currentUser;
		if (previous !== null && !sameCustomer(previous, next)) {
			this.cancelRenewal();
			// A token given as text belongs to the customer who just left.
			if (typeof this.tokenSource === 'string') this.tokenSource = null;
			if (typeof this.refreshTokenSource === 'string') this.refreshTokenSource = null;
		}
		this.currentUser = next;
		this.scheduleUpdate();
		return this;
	}

	addCategoryTags(...tags: string[]): this {
		this.assertAlive('addCategoryTags()');
		this.setTags(
			'categoryTags',
			withTags(this.categoryTags, validateTags(tags, 'addCategoryTags()'))
		);
		return this;
	}

	removeCategoryTags(...tags: string[]): this {
		this.assertAlive('removeCategoryTags()');
		this.setTags(
			'categoryTags',
			withoutTags(this.categoryTags, validateTags(tags, 'removeCategoryTags()'))
		);
		return this;
	}

	addFilterTags(...tags: string[]): this {
		this.assertAlive('addFilterTags()');
		this.setTags('filterTags', withTags(this.filterTags, validateTags(tags, 'addFilterTags()')));
		return this;
	}

	removeFilterTags(...tags: string[]): this {
		this.assertAlive('removeFilterTags()');
		this.setTags(
			'filterTags',
			withoutTags(this.filterTags, validateTags(tags, 'removeFilterTags()'))
		);
		return this;
	}

	token(value: string | TokenProvider | null): this {
		this.assertAlive('token()');
		this.tokenSource = validateCredential(value, 'token()');
		this.scheduleUpdate();
		return this;
	}

	refreshToken(value: string | TokenProvider | null): this {
		this.assertAlive('refreshToken()');
		this.refreshTokenSource = validateCredential(value, 'refreshToken()');
		this.scheduleUpdate();
		return this;
	}

	onRefreshToken(handler: TokenProvider | null): this {
		this.assertAlive('onRefreshToken()');
		this.refreshHandler = validateHandler(handler);
		return this;
	}

	formInitializers(values: Record<string, unknown> | null): this {
		this.assertAlive('formInitializers()');
		this.formValues = validateFormInitializers(values);
		this.scheduleUpdate();
		return this;
	}

	mount(place: string | Element): this {
		this.assertAlive('mount()');
		const next = validatePlace(place);
		this.forgetDetachedFrame();
		// Moving: a browser reloads an iframe that changes parent, so it is made again there.
		if (this.frame && resolvePlace(this.frame.env, next) !== this.frame.container) {
			this.removeFrame();
		}
		this.place = next;
		this.show('mount()');
		return this;
	}

	render(): this {
		this.assertAlive('render()');
		this.renderRequested = true;
		this.forgetDetachedFrame();
		this.show('render()');
		return this;
	}

	unmount(): this {
		this.assertAlive('unmount()');
		this.renderRequested = false;
		this.removeFrame();
		return this;
	}

	destroy(): void {
		if (this.destroyed) return;
		this.removeFrame();
		this.destroyed = true;
		this.renderRequested = false;
		this.place = null;
		this.currentUser = null;
		this.categoryTags = [];
		this.filterTags = [];
		this.tokenSource = null;
		this.refreshTokenSource = null;
		this.refreshHandler = null;
		this.formValues = {};
		this.emit('destroy', undefined);
		for (const listeners of Object.values(this.listeners)) listeners.clear();
		this.debug('destroyed');
	}

	on<K extends keyof HelpCenterEvents>(
		event: K,
		listener: (payload: HelpCenterEvents[K]) => void
	): this {
		this.assertAlive('on()');
		validateListener(event, listener, 'on()');
		this.listeners[event].add(listener);
		return this;
	}

	off<K extends keyof HelpCenterEvents>(
		event: K,
		listener: (payload: HelpCenterEvents[K]) => void
	): this {
		validateListener(event, listener, 'off()');
		this.listeners[event].delete(listener);
		return this;
	}

	/**
	 * Puts the page on the screen once both `mount()` and `render()` have been called.
	 *
	 * @param operation - The function name to use in the error.
	 */
	private show(operation: string): void {
		if (!this.renderRequested || this.place === null || this.frame) return;
		const env = getBrowserEnv();
		if (!env) {
			throw new HelpCenterError(
				'SSR_UNAVAILABLE',
				`${operation} needs a browser environment with window, document and postMessage.`,
				{ hint: 'Call this from client-side code, for example inside a mount effect.' }
			);
		}
		this.createFrame(env, resolvePlace(env, this.place), null);
	}

	/**
	 * Forgets an iframe that is no longer on the screen.
	 *
	 * @remarks
	 * An app that leaves a page often removes the mount element without calling `unmount()`. The
	 * next `mount()` or `render()` must then start fresh.
	 */
	private forgetDetachedFrame(): void {
		if (this.frame && !this.frame.iframe.isConnected) this.removeFrame();
	}

	/**
	 * Creates the iframe and starts listening to it.
	 *
	 * @param env - The browser globals.
	 * @param container - The element to put the iframe in.
	 * @param before - The node to put it in front of, or `null` for the end.
	 */
	private createFrame(env: BrowserEnv, container: Element, before: Node | null): void {
		const iframe = env.document.createElement('iframe');
		const instanceId = nextInstanceId();
		iframe.src = this.buildUrl(instanceId);
		iframe.title = 'Help Center';
		iframe.style.cssText = IFRAME_STYLE;
		iframe.setAttribute('loading', 'lazy');
		iframe.setAttribute('allow', 'clipboard-write');

		const frame: Frame = {
			iframe,
			container,
			env,
			instanceId,
			addressSettings: this.addressSettings(),
			ready: false,
			startedAt: Date.now(),
			listener: (event) => {
				this.onMessage(frame, event);
			}
		};
		this.frame = frame;
		env.window.addEventListener('message', frame.listener);
		container.insertBefore(iframe, before);
		this.debug(`shown as ${instanceId} from ${this.serverConfig.serverOrigin}`);
	}

	/**
	 * Loads the page again at its new address. Anything half-written in it is lost.
	 *
	 * @remarks
	 * The iframe is made again instead of getting a new `src`, because a new `src` adds a step to
	 * the browser's Back button, and going back would show the page of the old settings.
	 */
	private reload(frame: Frame): void {
		const { env, container } = frame;
		const before = frame.iframe.nextSibling;
		this.removeFrame();
		this.createFrame(env, container, before);
	}

	/**
	 * Removes the iframe and its listener, and drops any work still going on for it.
	 */
	private removeFrame(): void {
		const frame = this.frame;
		if (!frame) return;
		this.frame = null;
		this.contextVersion++;
		this.renewal = null;
		frame.env.window.removeEventListener('message', frame.listener);
		frame.iframe.remove();
		this.debug(`removed ${frame.instanceId}`);
	}

	/**
	 * Gives the address of the page for the settings of this moment.
	 */
	private buildUrl(instanceId: string): string {
		const path = [this.tenantSlug, this.portalId, this.treeId].map(encodeURIComponent).join('/');
		const url = new URL(`${this.serverConfig.serverOrigin}${EMBED_PATH}/${path}`);
		url.searchParams.set('instanceId', instanceId);
		for (const tag of this.filterTags) url.searchParams.append('tags[]', tag);
		url.searchParams.set('visibility', this.currentUser === null ? 'public' : 'authenticated');
		return url.toString();
	}

	/**
	 * Gives the settings that are part of the page's address. When they change, the page reloads.
	 */
	private addressSettings(): string {
		// Sorted, because the same tags in another order are not a reason to reload.
		return JSON.stringify([[...this.filterTags].sort(), this.currentUser !== null]);
	}

	/**
	 * Stores a new list of tags, if it is different.
	 */
	private setTags(kind: 'categoryTags' | 'filterTags', next: readonly string[]): void {
		// Adding or removing tags always changes the length, so an equal length means no change.
		if (next.length === this[kind].length) return;
		this[kind] = next;
		this.scheduleUpdate();
	}

	/**
	 * Notes that the page on the screen is out of date.
	 *
	 * @remarks
	 * The work happens once, after the calls made together have finished, so three tag changes in
	 * a row cause one reload.
	 */
	private scheduleUpdate(): void {
		if (!this.frame) return;
		// Whatever is being fetched for the old settings must not be sent any more.
		this.contextVersion++;
		if (this.updateQueued) return;
		this.updateQueued = true;
		void Promise.resolve().then(() => {
			this.applyUpdate();
		});
	}

	/**
	 * Brings the page on the screen up to date, with a reload or with a message.
	 */
	private applyUpdate(): void {
		this.updateQueued = false;
		const frame = this.frame;
		if (!frame) return;
		if (frame.addressSettings !== this.addressSettings()) {
			this.reload(frame);
		} else if (frame.ready) {
			void this.sendContext(frame);
		}
	}

	/**
	 * Handles a message, but only from this iframe, its server and its current page load.
	 */
	private onMessage(frame: Frame, event: MessageEvent): void {
		if (event.origin !== this.serverConfig.serverOrigin) return;
		if (event.source !== frame.iframe.contentWindow) return;
		const data: unknown = event.data;
		if (!isPlainObject(data) || data.instanceId !== frame.instanceId) return;

		if (data.type === HC_EMBED_READY) {
			frame.ready = true;
			const readyAfterMs = Date.now() - frame.startedAt;
			this.debug(`${frame.instanceId} ready after ${String(readyAfterMs)}ms`);
			this.emit('ready', { readyAfterMs });
			// A listener may have removed or reloaded the page.
			if (this.frame === frame) void this.sendContext(frame);
		} else if (data.type === HC_TOKEN_REFRESH_REQUEST) {
			void this.answerTokenRefresh(frame);
		}
	}

	/**
	 * Sends a message to the page. The browser delivers it only to the Help Center server.
	 */
	private post(frame: Frame, message: OutgoingMessage): void {
		frame.iframe.contentWindow?.postMessage(
			{ ...message, instanceId: frame.instanceId },
			this.serverConfig.serverOrigin
		);
	}

	/**
	 * Tells the page who the customer is. Token functions are asked each time.
	 */
	private async sendContext(frame: Frame): Promise<void> {
		const version = ++this.contextVersion;
		this.preparingContext = version;
		const [token, refreshToken] = await Promise.all([
			this.resolveCredential('token', this.tokenSource),
			this.resolveCredential('refreshToken', this.refreshTokenSource)
		]);
		if (this.preparingContext === version) this.preparingContext = 0;
		// Something changed while the tokens were loading: the page was removed, or a newer context
		// is on its way.
		if (version !== this.contextVersion) return;
		this.post(frame, {
			type: HC_SET_CONTEXT,
			payload: {
				token,
				refreshToken,
				user: this.currentUser,
				filterTags: this.filterTags,
				categoryTags: this.categoryTags,
				formInitializers: this.formValues
			}
		});
		this.debug(`context sent to ${frame.instanceId}`);
	}

	/**
	 * Gets a new token from the app and gives it to the page, or says why there is none.
	 */
	private async answerTokenRefresh(frame: Frame): Promise<void> {
		// One answer satisfies every request the page is waiting on.
		if (this.renewal !== null) return;
		const handler = this.refreshHandler;
		if (handler === null) {
			this.post(frame, { type: HC_TOKEN_REFRESH_FAILED, error: NO_REFRESH_HANDLER });
			this.reportError(
				new HelpCenterError(
					'CREDENTIAL_FAILED',
					'The token stopped working and there is no onRefreshToken function to get a new one.',
					{ hint: 'Call helpCenter.onRefreshToken(() => yourAuth.refresh()).' }
				)
			);
			return;
		}

		const renewal = {};
		this.renewal = renewal;
		const tokenBefore = this.tokenSource;
		let token: string | null = null;
		let failure: HelpCenterError | null = null;
		try {
			token = await askForToken(handler);
		} catch (error) {
			failure = toCredentialError('onRefreshToken', error);
		}
		// The page was removed, or the customer changed and the page already has its answer.
		if (this.renewal !== renewal) return;
		this.renewal = null;

		if (token === null) {
			failure ??= new HelpCenterError(
				'CREDENTIAL_FAILED',
				'The onRefreshToken function returned no token.'
			);
			this.rejectRenewal(frame, failure.message);
			this.reportError(failure);
		} else {
			// Later contexts must carry the new token, not the one that stopped working. A token the
			// app gave or removed in the meantime is newer, so it stays.
			if (typeof tokenBefore !== 'function' && this.tokenSource === tokenBefore) {
				this.tokenSource = token;
			}
			this.post(frame, { type: HC_TOKEN_REFRESH_RESPONSE, payload: { token } });
			this.debug(`token renewed for ${frame.instanceId}`);
			// A context prepared before the renewal may still carry the old token: prepare it again.
			if (this.preparingContext !== 0) this.scheduleUpdate();
		}
	}

	/**
	 * Stops waiting for a new token when the customer changes, and answers the page at once.
	 *
	 * @remarks
	 * The renewed token would belong to the customer who left, and the new customer may need a
	 * renewal of their own.
	 */
	private cancelRenewal(): void {
		if (this.renewal === null || !this.frame) return;
		this.renewal = null;
		this.rejectRenewal(this.frame, 'The user changed while the token was being renewed.');
	}

	/**
	 * Tells the page that there is no new token.
	 */
	private rejectRenewal(frame: Frame, detail: string): void {
		this.post(frame, { type: HC_TOKEN_REFRESH_FAILED, error: RENEWAL_REJECTED, detail });
	}

	/**
	 * Gives the text of a token.
	 *
	 * @returns The token, or `null` when there is none. Never rejects: a failure is reported
	 * through the `error` event.
	 */
	private async resolveCredential(
		step: CredentialStep,
		source: string | TokenProvider | null
	): Promise<string | null> {
		if (source === null || typeof source === 'string') return source;
		const version = this.contextVersion;
		try {
			return await askForToken(source);
		} catch (error) {
			if (version === this.contextVersion) this.reportError(toCredentialError(step, error));
			return null;
		}
	}

	/**
	 * Reports a failure. Without an `error` listener it goes to the console, never nowhere.
	 */
	private reportError(error: HelpCenterError): void {
		if (this.listeners.error.size === 0) {
			console.error(LOG_PREFIX, `${error.code}: ${error.message}`, error.hint ?? '');
			return;
		}
		this.emit('error', error);
	}

	/**
	 * Calls the listeners in the order they were added. One that throws does not stop the rest.
	 */
	private emit<K extends keyof HelpCenterEvents>(event: K, payload: HelpCenterEvents[K]): void {
		for (const listener of [...this.listeners[event]]) {
			try {
				listener(payload);
			} catch (error) {
				// A bug in the app's listener must not vanish silently, so this is not gated on debug.
				console.error(LOG_PREFIX, `listener for "${event}" threw:`, error);
			}
		}
	}

	/**
	 * Throws `INSTANCE_DESTROYED` after `destroy()`.
	 *
	 * @param operation - The function name to use in the error.
	 */
	private assertAlive(operation: string): void {
		if (!this.destroyed) return;
		throw new HelpCenterError(
			'INSTANCE_DESTROYED',
			`${operation} was called on a Help Center that was destroyed.`,
			{ hint: 'Ask actimo360.helpCenter() for a new one.' }
		);
	}

	/**
	 * Logs only when the app asked for it. Never pass a token value.
	 */
	private debug(message: string): void {
		if (this.serverConfig.debug) console.debug(LOG_PREFIX, `[${this.treeId}] ${message}`);
	}
}

/**
 * Gives an id that no other page load on this page has.
 */
function nextInstanceId(): string {
	return `hc_inst_${String(Date.now())}_${String(++instanceCounter)}`;
}

/**
 * Tells whether two users are the same customer, by the rule the Help Center page uses.
 */
function sameCustomer(a: User, b: User | null): boolean {
	return b !== null && a.externalId === b.externalId && a.email === b.email && a.phone === b.phone;
}

/**
 * Adds tags to a list. The same tag is kept once.
 */
function withTags(list: readonly string[], tags: readonly string[]): string[] {
	return [...new Set([...list, ...tags])];
}

/**
 * Removes tags from a list.
 */
function withoutTags(list: readonly string[], tags: readonly string[]): string[] {
	return list.filter((tag) => !tags.includes(tag));
}

/**
 * Finds the element to show the Help Center in.
 *
 * @throws `HelpCenterError` with the code `INVALID_OPTIONS` for a broken selector, or
 * `MOUNT_NOT_FOUND` when nothing matches.
 */
function resolvePlace(env: BrowserEnv, place: string | Element): Element {
	if (typeof place !== 'string') return place;
	let element: Element | null;
	try {
		element = env.document.querySelector(place);
	} catch (error) {
		throw new HelpCenterError('INVALID_OPTIONS', `mount() got an invalid selector: ${place}`, {
			cause: error
		});
	}
	if (!element) {
		throw new HelpCenterError('MOUNT_NOT_FOUND', `No element matches the selector "${place}".`, {
			hint: 'Call render() after the element exists, for example in a mount effect. Calling render() again retries.'
		});
	}
	return element;
}

/**
 * Calls a token function of the app and waits for it as long as it takes.
 *
 * @returns The token, or `null` when the function gave none.
 */
async function askForToken(provider: TokenProvider): Promise<string | null> {
	const value: unknown = await provider();
	return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Turns whatever a token function threw into a `HelpCenterError`.
 */
function toCredentialError(step: CredentialStep, error: unknown): HelpCenterError {
	return new HelpCenterError(
		'CREDENTIAL_FAILED',
		`The ${step} function failed: ${error instanceof Error ? error.message : String(error)}`,
		{ cause: error }
	);
}
