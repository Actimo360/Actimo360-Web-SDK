import { LOADER_SCRIPT_ID } from './constants.js';
import { getBrowserEnv, hasLoaderExecuted, type BrowserEnv } from './env.js';
import { HelpCenterError, ssrError } from './errors.js';
import type { ClientState } from './types.js';

export interface ScriptLoaderConfig {
	loaderUrl: string;
	timeoutMs: number;
	retries: number;
	retryDelayMs: number;
	nonce: string | undefined;
	debug: (message: string) => void;
}

/**
 * Loads the CRM loader script exactly once per page. Concurrent `load()` calls share one
 * promise. After a failure the next `load()` starts over, so a transient outage does not
 * permanently disable the client.
 */
export class ScriptLoader {
	state: ClientState = 'idle';
	private promise: Promise<void> | null = null;

	constructor(private readonly config: ScriptLoaderConfig) {}

	/** Origin of the loader URL. The loader derives the CRM origin the same way. */
	get crmOrigin(): string {
		return parseLoaderUrl(this.config.loaderUrl).origin;
	}

	load(): Promise<void> {
		if (this.promise && this.state !== 'failed') return this.promise;

		const env = getBrowserEnv();
		if (!env) return Promise.reject(ssrError('load()'));

		let url: URL;
		try {
			url = parseLoaderUrl(this.config.loaderUrl);
		} catch (error) {
			return Promise.reject(error instanceof Error ? error : new Error(String(error)));
		}

		this.state = 'loading';
		this.promise = this.run(env, url).then(
			() => {
				this.state = 'loaded';
			},
			(error: unknown) => {
				this.state = 'failed';
				throw error;
			}
		);
		return this.promise;
	}

	private async run(env: BrowserEnv, url: URL): Promise<void> {
		const existing = env.document.getElementById(LOADER_SCRIPT_ID);
		if (existing) {
			await this.attachToExisting(env, existing, url);
			return;
		}

		const { retries, retryDelayMs } = this.config;
		for (let attempt = 0; ; attempt++) {
			const script = this.inject(env, url);
			try {
				await this.waitForScript(script);
				this.verify(env);
				this.config.debug(`loader script executed after ${String(attempt + 1)} attempt(s)`);
				return;
			} catch (error) {
				script.remove();
				if (error instanceof HelpCenterError && error.code === 'LOADER_INCOMPATIBLE') throw error;
				if (attempt >= retries) {
					throw withAttempts(error, attempt + 1);
				}
				const delayMs = retryDelayMs * 2 ** attempt;
				this.config.debug(
					`loader attempt ${String(attempt + 1)} failed; retrying in ${String(delayMs)}ms`
				);
				await delay(delayMs);
				// Removing a <script> does not abort its fetch. If a slow earlier copy executed in the
				// meantime, use it rather than loading the script a second time.
				if (hasLoaderExecuted(env.window)) {
					this.config.debug('an earlier loader attempt executed late; not injecting again');
					return;
				}
			}
		}
	}

	private async attachToExisting(env: BrowserEnv, element: HTMLElement, url: URL): Promise<void> {
		const src = element.getAttribute('src') ?? '';
		let origin: string | null;
		try {
			origin = new URL(src, env.document.baseURI).origin;
		} catch {
			origin = null;
		}
		if (element.tagName !== 'SCRIPT' || origin !== url.origin) {
			throw new HelpCenterError(
				'LOADER_CONFLICT',
				`An element with id "${LOADER_SCRIPT_ID}" is already on the page and does not point at ${url.origin}.`,
				{
					hint: 'Only one Help Center loader can exist per page. Remove the other tag or use its origin.'
				}
			);
		}
		if (hasLoaderExecuted(env.window)) {
			this.config.debug('attached to a loader that already executed');
			return;
		}
		try {
			await this.waitForScript(element as HTMLScriptElement);
		} catch (error) {
			if (error instanceof HelpCenterError && error.code === 'LOADER_TIMEOUT') {
				throw new HelpCenterError(
					'LOADER_TIMEOUT',
					`An existing <script id="${LOADER_SCRIPT_ID}"> did not install window.HelpCenter within ${String(this.config.timeoutMs)}ms.`,
					{
						hint: 'The tag may have failed or thrown before the SDK attached. Remove it and let the SDK inject the loader, or check its URL.',
						cause: error
					}
				);
			}
			throw error;
		}
		this.verify(env);
		this.config.debug('attached to an existing loader script tag');
	}

	private inject(env: BrowserEnv, url: URL): HTMLScriptElement {
		const script = env.document.createElement('script');
		script.id = LOADER_SCRIPT_ID;
		script.async = true;
		if (this.config.nonce !== undefined) {
			script.setAttribute('nonce', this.config.nonce);
		}
		script.src = url.href;
		((env.document.head as HTMLElement | null) ?? env.document.documentElement).appendChild(script);
		return script;
	}

	private waitForScript(script: HTMLScriptElement): Promise<void> {
		return new Promise<void>((resolve, reject) => {
			const cleanup = (): void => {
				clearTimeout(timer);
				script.removeEventListener('load', onLoad);
				script.removeEventListener('error', onError);
			};
			const onLoad = (): void => {
				cleanup();
				resolve();
			};
			const onError = (): void => {
				cleanup();
				reject(
					new HelpCenterError(
						'LOADER_LOAD_FAILED',
						`The loader script at ${script.src} failed to load.`,
						{
							hint: 'Check the URL and that the host page allows the CRM origin in script-src.'
						}
					)
				);
			};
			const timer = setTimeout(() => {
				cleanup();
				reject(
					new HelpCenterError(
						'LOADER_TIMEOUT',
						`The loader script at ${script.src} did not load within ${String(this.config.timeoutMs)}ms.`
					)
				);
			}, this.config.timeoutMs);
			script.addEventListener('load', onLoad);
			script.addEventListener('error', onError);
		});
	}

	private verify(env: BrowserEnv): void {
		if (hasLoaderExecuted(env.window)) return;
		throw new HelpCenterError(
			'LOADER_INCOMPATIBLE',
			'The loader script loaded but did not install window.HelpCenter.',
			{
				hint: 'Confirm the URL points at the Help Center loader and that it did not throw on execution.'
			}
		);
	}
}

export function parseLoaderUrl(value: string): URL {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new HelpCenterError('INVALID_CONFIG', 'loaderUrl must be an absolute URL.', {
			hint: 'Example: https://crm.example.com/path/to/loader.js'
		});
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') {
		throw new HelpCenterError('INVALID_CONFIG', 'loaderUrl must use http or https.');
	}
	return url;
}

function withAttempts(error: unknown, attempts: number): unknown {
	if (!(error instanceof HelpCenterError)) return error;
	return new HelpCenterError(
		error.code,
		`${error.message} Gave up after ${String(attempts)} attempt(s).`,
		{
			...(error.hint === undefined ? {} : { hint: error.hint }),
			cause: error
		}
	);
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}
