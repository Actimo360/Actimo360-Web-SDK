import { describe, expect, it } from 'vitest';
import { HelpCenterError, isHelpCenterError } from '../src/errors.js';

describe('HelpCenterError', () => {
	it('carries code, hint and cause and survives instanceof', () => {
		const cause = new Error('inner');
		const err = new HelpCenterError('MOUNT_NOT_FOUND', 'boom', { hint: 'do x', cause });
		expect(err).toBeInstanceOf(Error);
		expect(err).toBeInstanceOf(HelpCenterError);
		expect(err.name).toBe('HelpCenterError');
		expect(err.code).toBe('MOUNT_NOT_FOUND');
		expect(err.hint).toBe('do x');
		expect(err.cause).toBe(cause);
	});

	it('isHelpCenterError narrows by code', () => {
		const err = new HelpCenterError('CREDENTIAL_FAILED', 'slow');
		expect(isHelpCenterError(err)).toBe(true);
		expect(isHelpCenterError(err, 'CREDENTIAL_FAILED')).toBe(true);
		expect(isHelpCenterError(err, 'MOUNT_NOT_FOUND')).toBe(false);
		expect(isHelpCenterError(new Error('x'))).toBe(false);
	});
});
