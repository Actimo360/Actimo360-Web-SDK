import { MESSAGE_EMBED_READY, MESSAGE_TOKEN_REFRESH_REQUEST } from './constants.js';
import type { Emitter } from './emitter.js';
import type { LoaderGlobal } from './env.js';
import { HelpCenterError } from './errors.js';
import type {
	DestroyReason,
	HelpCenterInstance,
	InstanceEvents,
	InstanceState,
	ReadyInfo,
	RenderOptions,
	WaitForReadyOptions
} from './types.js';

export interface InstanceDeps {
	id: string;
	iframe: HTMLIFrameElement;
	container: Element;
	options: Readonly<RenderOptions>;
	readyTimeoutMs: number;
	emitter: Emitter<InstanceEvents>;
	getLoader: () => LoaderGlobal | undefined;
	onDestroyed: (instance: HelpCenterInstanceImpl) => void;
	debug: (message: string) => void;
}

export class HelpCenterInstanceImpl implements HelpCenterInstance {
	readonly id: string;
	readonly iframe: HTMLIFrameElement;
	readonly container: Element;
	readonly options: Readonly<RenderOptions>;
	private currentState: InstanceState = 'mounted';
	private readyInfo: ReadyInfo | null = null;
	private renderedAt = Date.now();
	private readyTimer: ReturnType<typeof setTimeout> | null = null;
	private readonly deps: InstanceDeps;

	constructor(deps: InstanceDeps) {
		this.deps = deps;
		this.id = deps.id;
		this.iframe = deps.iframe;
		this.container = deps.container;
		this.options = deps.options;
		this.armReadyTimer();
	}

	get state(): InstanceState {
		return this.currentState;
	}

	on<K extends keyof InstanceEvents>(
		event: K,
		handler: (payload: InstanceEvents[K]) => void
	): () => void {
		return this.deps.emitter.on(event, handler);
	}

	once<K extends keyof InstanceEvents>(
		event: K,
		handler: (payload: InstanceEvents[K]) => void
	): () => void {
		return this.deps.emitter.once(event, handler);
	}

	waitForReady(options: WaitForReadyOptions = {}): Promise<ReadyInfo> {
		if (this.currentState === 'destroyed') {
			return Promise.reject(destroyedError(this.id));
		}
		if (this.currentState === 'ready' && this.readyInfo) {
			return Promise.resolve(this.readyInfo);
		}
		const timeoutMs = options.timeoutMs ?? this.deps.readyTimeoutMs;
		return new Promise<ReadyInfo>((resolve, reject) => {
			const cleanup = (): void => {
				clearTimeout(timer);
				offReady();
				offDestroyed();
			};
			const offReady = this.deps.emitter.once('ready', (info) => {
				cleanup();
				resolve(info);
			});
			const offDestroyed = this.deps.emitter.once('destroyed', () => {
				cleanup();
				reject(destroyedError(this.id));
			});
			const timer = setTimeout(() => {
				cleanup();
				reject(
					new HelpCenterError(
						'READY_TIMEOUT',
						`Instance ${this.id} did not report ready within ${String(timeoutMs)}ms.`,
						{
							hint: 'Give the mount element an explicit height, and check that the CRM allows this origin in frame-ancestors.'
						}
					)
				);
			}, timeoutMs);
		});
	}

	reload(): Promise<void> {
		if (this.currentState === 'destroyed') {
			return Promise.reject(destroyedError(this.id));
		}
		this.currentState = 'mounted';
		this.readyInfo = null;
		this.renderedAt = Date.now();
		this.armReadyTimer();
		// Reassigning src makes the browser navigate the frame again. The loader keeps its
		// registry entry and treats the next HC_EMBED_READY as a repeat handshake.
		const src = this.iframe.getAttribute('src');
		if (src !== null) this.iframe.setAttribute('src', src);
		this.deps.debug(`instance ${this.id} reloaded`);
		return Promise.resolve();
	}

	destroy(): void {
		this.destroyWith('destroy');
	}

	destroyWith(reason: DestroyReason): void {
		if (this.currentState === 'destroyed') return;
		this.currentState = 'destroyed';
		this.clearReadyTimer();

		const loader = this.deps.getLoader();
		if (loader) {
			try {
				loader('destroy', this.id);
			} catch (error) {
				this.deps.debug(`loader destroy threw for ${this.id}: ${String(error)}`);
			}
		}
		// If the loader global was replaced by a second load, its destroy is a silent no-op.
		// Remove the iframe ourselves so the DOM is clean either way.
		if (this.iframe.isConnected) {
			this.iframe.remove();
			this.deps.debug(`iframe for ${this.id} removed by the SDK`);
		}

		this.deps.emitter.emit('destroyed', { reason });
		this.deps.emitter.clear();
		this.deps.onDestroyed(this);
		this.deps.debug(`instance ${this.id} destroyed (${reason})`);
	}

	/** Called by the client for every message that passed the origin, source and id checks. */
	handleMessage(type: string, data: unknown): void {
		if (this.currentState === 'destroyed') return;
		this.deps.emitter.emit('message', { type, data });
		if (type === MESSAGE_EMBED_READY) {
			this.markReady();
		} else if (type === MESSAGE_TOKEN_REFRESH_REQUEST) {
			this.deps.emitter.emit('refresh-requested', {});
		}
	}

	private markReady(): void {
		this.clearReadyTimer();
		const info: ReadyInfo = { readyAfterMs: Date.now() - this.renderedAt };
		this.currentState = 'ready';
		this.readyInfo = info;
		this.deps.debug(`instance ${this.id} ready after ${String(info.readyAfterMs)}ms`);
		this.deps.emitter.emit('ready', info);
	}

	private armReadyTimer(): void {
		this.clearReadyTimer();
		const waitedMs = this.deps.readyTimeoutMs;
		this.readyTimer = setTimeout(() => {
			this.readyTimer = null;
			if (this.currentState !== 'mounted') return;
			this.currentState = 'timed-out';
			this.deps.debug(`instance ${this.id} not ready after ${String(waitedMs)}ms`);
			this.deps.emitter.emit('timeout', { waitedMs });
		}, waitedMs);
	}

	private clearReadyTimer(): void {
		if (this.readyTimer !== null) {
			clearTimeout(this.readyTimer);
			this.readyTimer = null;
		}
	}
}

function destroyedError(id: string): HelpCenterError {
	return new HelpCenterError('INSTANCE_DESTROYED', `Instance ${id} has been destroyed.`);
}
