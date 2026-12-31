import type { HelpCenterError } from './errors';

/**
 * Options of the `Actimo360` constructor.
 */
export interface Actimo360Options {
	/**
	 * Which Actimo360 server to use: `prod` is the live server, `dev` the test server. Both
	 * addresses are built in.
	 *
	 * @remarks
	 * The ids belong to one server: a `portalId` or `treeId` from `dev` may not exist on `prod`.
	 *
	 * @defaultValue `'prod'`
	 */
	env?: 'prod' | 'dev';

	/**
	 * Logs what the SDK does to `console.debug`. Token values are never logged.
	 *
	 * @defaultValue `false`
	 */
	debug?: boolean;
}

/**
 * Says which Help Center to give. The three ids are required.
 */
export interface HelpCenterIds {
	/** Which company. */
	tenantSlug: string;

	/** Which portal of that company. */
	portalId: string;

	/** Which set of topics to show. */
	treeId: string;
}

/**
 * Who the customer is.
 *
 * @remarks
 * The server only checks the customer when `email`, `phone` or `externalId` is given.
 */
export interface User {
	/** The customer's email address. */
	email?: string;

	/** The customer's phone number. */
	phone?: string;

	/** The customer's name. */
	name?: string;

	/** The customer's id in your own system. */
	externalId?: string;

	/** Anything extra you want to attach. Plain data only. */
	metadata?: Record<string, unknown>;
}

/**
 * A function that gets a token. It may be async.
 *
 * @returns The token, or `null` or `undefined` when there is none.
 */
export type TokenProvider = () => string | null | undefined | Promise<string | null | undefined>;

/**
 * What a Help Center is doing right now.
 *
 * @remarks
 * - `idle`: not on the screen.
 * - `loading`: on the screen, and the page has not said it opened yet.
 * - `ready`: on the screen and open.
 * - `destroyed`: `destroy()` was called. Ask `actimo360.helpCenter()` for a new one.
 */
export type HelpCenterState = 'idle' | 'loading' | 'ready' | 'destroyed';

/**
 * What a `ready` listener receives.
 */
export interface ReadyInfo {
	/** Milliseconds between putting the page on the screen and the page saying it opened. */
	readyAfterMs: number;
}

/**
 * Typed `on()` and `off()`, in the style of the JavaScript event emitter.
 *
 * @typeParam Events - Maps each event name to what its listeners receive.
 */
export interface EventEmitter<Events> {
	/**
	 * Adds a listener. The same listener is kept once.
	 *
	 * @param event - The name of the event.
	 * @param listener - Called each time the event happens.
	 * @returns The same object, for chaining.
	 */
	on<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void): this;

	/**
	 * Removes a listener. Does nothing when it was not added.
	 *
	 * @param event - The name of the event.
	 * @param listener - The same function that was given to `on()`.
	 * @returns The same object, for chaining.
	 */
	off<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void): this;
}

/**
 * The events of a Help Center, and what their listeners receive.
 */
export interface HelpCenterEvents {
	/** The page opened. Happens again after every reload. */
	ready: ReadyInfo;

	/** Something failed while the Help Center was on the screen. Check `error.code`. */
	error: HelpCenterError;

	/** `destroy()` was called. Happens once; the listeners are removed afterwards. */
	destroy: undefined;
}

/**
 * One Help Center.
 *
 * @remarks
 * Every function except `destroy()` returns the same Help Center, so calls can be chained. Any
 * function can also be called alone, later, from another place.
 *
 * A wrong value throws a `HelpCenterError` with the code `INVALID_OPTIONS`. After `destroy()`,
 * every function except `destroy()` and `off()` throws `INSTANCE_DESTROYED`.
 */
export interface HelpCenter extends EventEmitter<HelpCenterEvents> {
	/** Which company, as given to `helpCenter()`. */
	readonly tenantSlug: string;

	/** Which portal, as given to `helpCenter()`. */
	readonly portalId: string;

	/** Which set of topics, as given to `helpCenter()`. */
	readonly treeId: string;

	/** What this Help Center is doing right now. */
	readonly state: HelpCenterState;

	/**
	 * Says who the customer is. A new user fully replaces the old one.
	 *
	 * @remarks
	 * A token given as text belongs to the old user and is forgotten when the user changes. Tags
	 * are not changed. The page reloads when a guest logs in or a user logs out.
	 *
	 * @param details - The customer, or `null` for "logged out".
	 * @returns The same Help Center, for chaining.
	 */
	user(details: User | null): this;

	/**
	 * Adds tags to the tickets the customer creates. The same tag is kept once.
	 *
	 * @param tags - The tags to add.
	 * @returns The same Help Center, for chaining.
	 */
	addCategoryTags(...tags: string[]): this;

	/**
	 * Removes ticket tags. Does nothing for a tag that is not there.
	 *
	 * @param tags - The tags to remove.
	 * @returns The same Help Center, for chaining.
	 */
	removeCategoryTags(...tags: string[]): this;

	/**
	 * Adds tags that choose which topics are shown. The same tag is kept once.
	 *
	 * @remarks
	 * The page reloads when the list changes while it is on the screen. Calls made together cause
	 * one reload.
	 *
	 * @param tags - The tags to add.
	 * @returns The same Help Center, for chaining.
	 */
	addFilterTags(...tags: string[]): this;

	/**
	 * Removes topic tags. Does nothing for a tag that is not there.
	 *
	 * @remarks
	 * Reloads the page in the same way as `addFilterTags()`.
	 *
	 * @param tags - The tags to remove.
	 * @returns The same Help Center, for chaining.
	 */
	removeFilterTags(...tags: string[]): this;

	/**
	 * Gives the customer's token.
	 *
	 * @param value - The token, a function that gets it, or `null` to remove it.
	 * @returns The same Help Center, for chaining.
	 */
	token(value: string | TokenProvider | null): this;

	/**
	 * Gives the second token, which is sent together with the first.
	 *
	 * @param value - The token, a function that gets it, or `null` to remove it.
	 * @returns The same Help Center, for chaining.
	 */
	refreshToken(value: string | TokenProvider | null): this;

	/**
	 * Says how to get a new token when the old one stops working.
	 *
	 * @param handler - A function that gets a new token, or `null` to remove it.
	 * @returns The same Help Center, for chaining.
	 */
	onRefreshToken(handler: TokenProvider | null): this;

	/**
	 * Fills in ticket fields in advance. Replaces the earlier values.
	 *
	 * @param values - Field names and values, or `null` to clear them.
	 * @returns The same Help Center, for chaining.
	 */
	formInitializers(values: Record<string, unknown> | null): this;

	/**
	 * Says where to show it. The place must have a height.
	 *
	 * @param place - A CSS selector or an element.
	 * @returns The same Help Center, for chaining.
	 * @throws `HelpCenterError` when it can be shown now but is not, for the same reasons as
	 * `render()`.
	 */
	mount(place: string | Element): this;

	/**
	 * Says "show it". It appears once both `mount()` and `render()` have been called, in either
	 * order.
	 *
	 * @returns The same Help Center, for chaining.
	 * @throws `HelpCenterError` with one of these codes:
	 * `MOUNT_NOT_FOUND` when no element matches the selector,
	 * `SSR_UNAVAILABLE` when there is no browser.
	 */
	render(): this;

	/**
	 * Takes it off the screen but remembers the settings. `render()` shows it again.
	 *
	 * @returns The same Help Center, for chaining.
	 */
	unmount(): this;

	/**
	 * Takes it off the screen, forgets everything and tells the `destroy` listeners. Calling it
	 * again does nothing.
	 */
	destroy(): void;
}
