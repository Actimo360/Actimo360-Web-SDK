// The web SDK's copy of the names and shapes in the page's own `protocol.ts`. What the page was
// seen to accept is recorded in docs/SDK_GUIDE.md section 10.

import type { User } from './types';

/**
 * The page says: "I have opened. Who is the customer?"
 *
 * @internal
 */
export const HC_EMBED_READY = 'HC_EMBED_READY';

/**
 * The SDK answers: "Here are the customer, tokens, ticket tags and form values."
 *
 * @internal
 */
export const HC_SET_CONTEXT = 'HC_SET_CONTEXT';

/**
 * The page says: "The token stopped working. Please get a new one."
 *
 * @internal
 */
export const HC_TOKEN_REFRESH_REQUEST = 'HC_TOKEN_REFRESH_REQUEST';

/**
 * The SDK answers: "Here is the new token."
 *
 * @internal
 */
export const HC_TOKEN_REFRESH_RESPONSE = 'HC_TOKEN_REFRESH_RESPONSE';

/**
 * The SDK answers: "I could not get a new one."
 *
 * @internal
 */
export const HC_TOKEN_REFRESH_FAILED = 'HC_TOKEN_REFRESH_FAILED';

/**
 * The `error` of `HC_TOKEN_REFRESH_FAILED` when the `onRefreshToken` function failed.
 *
 * @internal
 */
export const RENEWAL_REJECTED = 'RENEWAL_REJECTED';

/**
 * The `error` of `HC_TOKEN_REFRESH_FAILED` when the app gave no `onRefreshToken` function.
 *
 * @internal
 */
export const NO_REFRESH_HANDLER = 'NO_REFRESH_HANDLER';

/**
 * The `payload` of `HC_SET_CONTEXT`: every setting of the app that travels in a message.
 *
 * @remarks
 * The app can give eleven settings. Six are here. The other five reach the page another way,
 * because they cannot or need not be in a message:
 *
 * - `tenantSlug`, `portalId`, `treeId`: in the page's address, which is how the server knows
 *   which page to serve (`buildUrl` in `help-center.ts`).
 * - `mount`: stays in the app. It is a place on the app's own page.
 * - `onRefreshToken`: a function, and a browser cannot send a function in a message. The SDK
 *   keeps it, calls it when the page sends `HC_TOKEN_REFRESH_REQUEST`, and sends the result as
 *   `HC_TOKEN_REFRESH_RESPONSE`.
 *
 * `token` and `refreshToken` may be functions too; the SDK calls them and sends their results.
 *
 * One value of the wrong type makes the page ignore the whole message, so everything here is
 * checked in `validate.ts` before it is stored.
 */
interface ContextPayload {
	token: string | null;
	refreshToken: string | null;
	user: User | null;
	/** Sent as the loader sends it. The page takes the filter tags from its address. */
	filterTags: readonly string[];
	categoryTags: readonly string[];
	formInitializers: Record<string, unknown>;
}

/**
 * What the SDK sends.
 *
 * @remarks
 * An `instanceId` is added when the message is posted, so that two Help Centers on one page do
 * not get mixed up.
 *
 * @internal
 */
export type OutgoingMessage =
	| { type: typeof HC_SET_CONTEXT; payload: ContextPayload }
	| { type: typeof HC_TOKEN_REFRESH_RESPONSE; payload: { token: string } }
	| {
			type: typeof HC_TOKEN_REFRESH_FAILED;
			error: typeof RENEWAL_REJECTED | typeof NO_REFRESH_HANDLER;
			detail?: string;
	  };
