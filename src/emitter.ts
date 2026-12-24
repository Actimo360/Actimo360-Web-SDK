export type Handler<T> = (payload: T) => void;
type AnyHandler = (payload: never) => void;

/**
 * Minimal typed event emitter. Handlers run synchronously in subscription order. A throwing
 * handler never affects other handlers or the caller; the error goes to `onHandlerError`.
 */
export class Emitter<Events extends object> {
	private readonly handlers = new Map<keyof Events, Set<AnyHandler>>();

	constructor(private readonly onHandlerError: (event: keyof Events, error: unknown) => void) {}

	on<K extends keyof Events>(event: K, handler: Handler<Events[K]>): () => void {
		let set = this.handlers.get(event);
		if (!set) {
			set = new Set();
			this.handlers.set(event, set);
		}
		const entry = handler as AnyHandler;
		set.add(entry);
		return () => {
			set.delete(entry);
		};
	}

	once<K extends keyof Events>(event: K, handler: Handler<Events[K]>): () => void {
		const off = this.on(event, (payload) => {
			off();
			handler(payload);
		});
		return off;
	}

	emit<K extends keyof Events>(event: K, payload: Events[K]): void {
		const set = this.handlers.get(event);
		if (!set) return;
		for (const handler of Array.from(set)) {
			try {
				(handler as Handler<Events[K]>)(payload);
			} catch (error) {
				this.onHandlerError(event, error);
			}
		}
	}

	clear(): void {
		this.handlers.clear();
	}
}
