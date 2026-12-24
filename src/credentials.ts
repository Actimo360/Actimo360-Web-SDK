import type { Emitter } from './emitter.js';
import { HelpCenterError } from './errors.js';
import type { CredentialProvider, CredentialStep, InstanceEvents } from './types.js';

export type WrappedCredential = () => Promise<string | null>;

/**
 * Wraps a host credential option so the SDK can observe it without changing what the loader
 * sees. Strings become functions because the loader ignores a string `token`. The value itself
 * is never logged, never put in an event and never put in an error message.
 */
export function wrapCredential(
	step: CredentialStep,
	source: string | CredentialProvider | undefined,
	timeoutMs: number,
	emitter: Emitter<InstanceEvents>
): WrappedCredential | undefined {
	if (source === undefined) return undefined;
	const provider: CredentialProvider = typeof source === 'string' ? () => source : source;

	return () =>
		new Promise<string | null>((resolve, reject) => {
			const started = Date.now();
			let settled = false;

			const timer = setTimeout(() => {
				if (settled) return;
				settled = true;
				const error = new HelpCenterError(
					'CREDENTIAL_TIMEOUT',
					`The ${step} provider did not settle within ${String(timeoutMs)}ms.`,
					{ hint: 'Make the provider resolve faster or raise credentialTimeoutMs.' }
				);
				emitter.emit('credential-error', { step, error, timedOut: true });
				reject(error);
			}, timeoutMs);

			const finish = (): boolean => {
				if (settled) return false;
				settled = true;
				clearTimeout(timer);
				return true;
			};

			let pending: Promise<string | null | undefined>;
			try {
				pending = Promise.resolve(provider());
			} catch (error) {
				pending = Promise.reject(error instanceof Error ? error : new Error(String(error)));
			}

			pending.then(
				(value) => {
					if (!finish()) return;
					const normalized = typeof value === 'string' ? value : null;
					emitter.emit('credential-resolved', {
						step,
						durationMs: Date.now() - started,
						hasValue: normalized !== null && normalized.length > 0
					});
					resolve(normalized);
				},
				(error: unknown) => {
					// A rejection after the timeout is swallowed here so it never surfaces as unhandled.
					if (!finish()) return;
					emitter.emit('credential-error', { step, error, timedOut: false });
					reject(error instanceof Error ? error : new Error(String(error)));
				}
			);
		});
}
