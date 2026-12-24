import { describe, expect, it } from 'vitest';
import { HelpCenterError, isHelpCenterError } from '../src/errors.js';

describe('HelpCenterError', () => {
	it('carries code, hint and cause and survives instanceof', () => {
		const cause = new Error('inner');
		const err = new HelpCenterError('RENDER_FAILED', 'boom', { hint: 'do x', cause });
		expect(err).toBeInstanceOf(Error);
		expect(err).toBeInstanceOf(HelpCenterError);
		expect(err.name).toBe('HelpCenterError');
		expect(err.code).toBe('RENDER_FAILED');
		expect(err.hint).toBe('do x');
		expect(err.cause).toBe(cause);
	});

	it('isHelpCenterError narrows by code', () => {
		const err = new HelpCenterError('READY_TIMEOUT', 'slow');
		expect(isHelpCenterError(err)).toBe(true);
		expect(isHelpCenterError(err, 'READY_TIMEOUT')).toBe(true);
		expect(isHelpCenterError(err, 'RENDER_FAILED')).toBe(false);
		expect(isHelpCenterError(new Error('x'))).toBe(false);
	});
});
