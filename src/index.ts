/**
 * Shows the Actimo360 Help Center inside a web page.
 *
 * @remarks
 * Nothing in this package touches `window` or `document` when it is imported, so it is safe to
 * import in server-rendered code.
 *
 * @packageDocumentation
 */

export { Actimo360 } from './client';
export { isHelpCenterSupported } from './browser';
export { HelpCenterError, isHelpCenterError } from './errors';
export type { HelpCenterErrorCode, HelpCenterErrorOptions } from './errors';
export type {
	Actimo360Options,
	EventEmitter,
	HelpCenter,
	HelpCenterEvents,
	HelpCenterIds,
	HelpCenterState,
	User,
	ReadyInfo,
	TokenProvider
} from './types';
