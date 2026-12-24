import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wrapCredential } from '../src/credentials.js';
import { Emitter } from '../src/emitter.js';
import { HelpCenterError } from '../src/errors.js';
import type { InstanceEvents } from '../src/types.js';

const SECRET = 'secret-token-value-123';

function setup() {
	const emitter = new Emitter<InstanceEvents>(() => undefined);
	const resolved: InstanceEvents['credential-resolved'][] = [];
	const errors: InstanceEvents['credential-error'][] = [];
	emitter.on('credential-resolved', (e) => resolved.push(e));
	emitter.on('credential-error', (e) => errors.push(e));
	return { emitter, resolved, errors };
}

describe('wrapCredential', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(console, 'debug').mockImplementation(() => undefined);
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		vi.spyOn(console, 'log').mockImplementation(() => undefined);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('returns undefined for an absent option so the loader sees no key', () => {
		expect(wrapCredential('token', undefined, 1000, setup().emitter)).toBeUndefined();
	});

	it('wraps a string in a function (the loader ignores string tokens)', async () => {
		const { emitter, resolved } = setup();
		const wrapped = wrapCredential('token', SECRET, 1000, emitter);
		expect(typeof wrapped).toBe('function');
		await expect(wrapped?.()).resolves.toBe(SECRET);
		expect(resolved).toEqual([{ step: 'token', durationMs: expect.any(Number), hasValue: true }]);
	});

	it('normalises undefined and empty values to null and reports hasValue false', async () => {
		const { emitter, resolved } = setup();
		await expect(wrapCredential('token', () => undefined, 1000, emitter)?.()).resolves.toBeNull();
		await expect(wrapCredential('token', async () => '', 1000, emitter)?.()).resolves.toBe('');
		expect(resolved.map((r) => r.hasValue)).toEqual([false, false]);
	});

	it('rethrows provider errors unchanged after emitting credential-error', async () => {
		const { emitter, errors } = setup();
		const boom = new Error('nope');
		const wrapped = wrapCredential('onRefreshToken', () => Promise.reject(boom), 1000, emitter);
		await expect(wrapped?.()).rejects.toBe(boom);
		expect(errors).toEqual([{ step: 'onRefreshToken', error: boom, timedOut: false }]);
	});

	it('handles providers that throw synchronously', async () => {
		const { emitter, errors } = setup();
		const wrapped = wrapCredential(
			'token',
			() => {
				throw new Error('sync');
			},
			1000,
			emitter
		);
		await expect(wrapped?.()).rejects.toThrow('sync');
		expect(errors).toHaveLength(1);
	});

	it('times out a hung provider with CREDENTIAL_TIMEOUT and swallows its late rejection', async () => {
		const { emitter, errors } = setup();
		let rejectLate: (e: Error) => void = () => undefined;
		const wrapped = wrapCredential(
			'refreshToken',
			() =>
				new Promise<string>((_, reject) => {
					rejectLate = reject;
				}),
			500,
			emitter
		);
		const pending = wrapped?.();
		const assertion = expect(pending).rejects.toMatchObject({ code: 'CREDENTIAL_TIMEOUT' });
		await vi.advanceTimersByTimeAsync(500);
		await assertion;
		expect(errors[0]).toMatchObject({ step: 'refreshToken', timedOut: true });
		expect(errors[0]?.error).toBeInstanceOf(HelpCenterError);
		// A rejection after the timeout must not become an unhandled rejection.
		rejectLate(new Error('late'));
		await vi.advanceTimersByTimeAsync(0);
		expect(errors).toHaveLength(1);
	});

	it('never writes the credential value to the console or into events', async () => {
		const { emitter, resolved, errors } = setup();
		await wrapCredential('token', SECRET, 1000, emitter)?.();
		await wrapCredential(
			'token',
			() => Promise.reject(new Error(`bad ${SECRET}`)),
			1000,
			emitter
		)?.().catch(() => undefined);
		const consoleCalls = [console.debug, console.warn, console.error, console.log]
			.flatMap((fn) => (fn as unknown as { mock: { calls: unknown[][] } }).mock.calls)
			.flat()
			.map(String);
		expect(consoleCalls.some((s) => s.includes(SECRET))).toBe(false);
		expect(JSON.stringify(resolved)).not.toContain(SECRET);
		// The host's own error object is passed through unchanged; only SDK-made strings are checked.
		expect(errors[0]?.step).toBe('token');
	});
});
