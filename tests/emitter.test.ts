import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../src/emitter.js';

interface Events {
	a: number;
	b: string;
}

describe('Emitter', () => {
	it('calls handlers in order and supports unsubscribe', () => {
		const emitter = new Emitter<Events>(() => undefined);
		const seen: number[] = [];
		const off = emitter.on('a', (n) => seen.push(n));
		emitter.on('a', (n) => seen.push(n * 10));
		emitter.emit('a', 1);
		off();
		emitter.emit('a', 2);
		expect(seen).toEqual([1, 10, 20]);
	});

	it('once fires a single time', () => {
		const emitter = new Emitter<Events>(() => undefined);
		const handler = vi.fn();
		emitter.once('b', handler);
		emitter.emit('b', 'x');
		emitter.emit('b', 'y');
		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('isolates throwing handlers', () => {
		const onError = vi.fn();
		const emitter = new Emitter<Events>(onError);
		const second = vi.fn();
		emitter.on('a', () => {
			throw new Error('bad');
		});
		emitter.on('a', second);
		expect(() => {
			emitter.emit('a', 1);
		}).not.toThrow();
		expect(second).toHaveBeenCalledWith(1);
		expect(onError).toHaveBeenCalledWith('a', expect.any(Error));
	});

	it('clear drops every handler', () => {
		const emitter = new Emitter<Events>(() => undefined);
		const handler = vi.fn();
		emitter.on('a', handler);
		emitter.clear();
		emitter.emit('a', 1);
		expect(handler).not.toHaveBeenCalled();
	});
});
