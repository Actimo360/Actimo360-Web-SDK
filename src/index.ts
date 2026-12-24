/**
 * Actimo360 Web SDK.
 *
 * Typed wrapper around the Help Center embed loader. Nothing in this module touches `window`
 * or `document` at import time, so it is safe to import in server-rendered code.
 *
 * @packageDocumentation
 */

export { createHelpCenter } from './client.js';
export { isHelpCenterSupported } from './env.js';
export { HelpCenterError, isHelpCenterError } from './errors.js';
export type { HelpCenterErrorCode, HelpCenterErrorOptions } from './errors.js';
export type {
	ClientState,
	CredentialProvider,
	CredentialStep,
	DestroyReason,
	HelpCenterClient,
	HelpCenterConfig,
	HelpCenterInstance,
	HelpCenterPortal,
	HelpCenterUser,
	InstanceEvents,
	InstanceFilter,
	InstanceState,
	LoaderLoadConfig,
	MaybePromise,
	PortalOptions,
	ReadyInfo,
	RenderOptions,
	TreeRenderOptions,
	WaitForReadyOptions
} from './types.js';
