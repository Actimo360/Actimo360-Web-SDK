import { LOADER_SCRIPT_ID } from '../../src/constants.js';

export const LOADER_URL = 'https://crm.example.test/sdk/loader.js';
export const CRM_ORIGIN = 'https://crm.example.test';

export interface FakeLoaderOptions {
	/** Fire `error` instead of `load` for the first N script tags. */
	failFirst?: number;
	/** Never fire load or error. */
	hang?: boolean;
	/** Fire load but do not define window.HelpCenter. */
	skipGlobal?: boolean;
	/** On render, do not append an iframe (mimics a loader-side validation failure). */
	skipIframe?: boolean;
	/** On render, append an iframe without the instanceId query parameter. */
	skipInstanceId?: boolean;
}

export interface FakeLoader {
	calls: unknown[][];
	scripts: HTMLScriptElement[];
	registry: Map<string, { iframe: HTMLIFrameElement; options: Record<string, unknown> }>;
	uninstall(): void;
}

let counter = 0;

/**
 * Reproduces only the loader behaviour verified in docs/RESEARCH.md: a global function,
 * `render` that appends an iframe with an `instanceId` query parameter and keeps a registry,
 * and `destroy` that removes the iframe by id.
 */
export function installFakeLoader(options: FakeLoaderOptions = {}): FakeLoader {
	const calls: unknown[][] = [];
	const scripts: HTMLScriptElement[] = [];
	const registry = new Map<
		string,
		{ iframe: HTMLIFrameElement; options: Record<string, unknown> }
	>();
	let failures = 0;

	const global = (method: string, ...args: unknown[]): void => {
		calls.push([method, ...args]);
		if (method === 'render') {
			const opts = args[0] as Record<string, unknown>;
			if (options.skipIframe) return;
			const id = `hc_inst_${String(Date.now())}_${String(++counter)}`;
			const iframe = document.createElement('iframe');
			const url = new URL(
				`${CRM_ORIGIN}/embed/${String(opts.tenantSlug)}/${String(opts.portalId)}/${String(opts.treeId)}`
			);
			if (!options.skipInstanceId) url.searchParams.set('instanceId', id);
			iframe.src = url.toString();
			registry.set(id, { iframe, options: opts });
			(opts.mount as Element).appendChild(iframe);
		} else if (method === 'destroy') {
			const entry = registry.get(String(args[0]));
			if (entry) {
				entry.iframe.remove();
				registry.delete(String(args[0]));
			}
		}
	};

	const observer = new MutationObserver((records) => {
		for (const record of records) {
			for (const node of Array.from(record.addedNodes)) {
				if (!(node instanceof HTMLScriptElement) || node.id !== LOADER_SCRIPT_ID) continue;
				scripts.push(node);
				if (options.hang) continue;
				if (failures < (options.failFirst ?? 0)) {
					failures++;
					node.dispatchEvent(new Event('error'));
					continue;
				}
				if (!options.skipGlobal) {
					(window as unknown as Record<string, unknown>).HelpCenter = global;
				}
				node.dispatchEvent(new Event('load'));
			}
		}
	});
	observer.observe(document.documentElement, { childList: true, subtree: true });

	return {
		calls,
		scripts,
		registry,
		uninstall() {
			observer.disconnect();
			delete (window as unknown as Record<string, unknown>).HelpCenter;
			document.getElementById(LOADER_SCRIPT_ID)?.remove();
		}
	};
}

/** Posts a message to the host window as the embed inside `iframe` would. */
export function postFromEmbed(
	iframe: HTMLIFrameElement,
	data: Record<string, unknown>,
	origin: string = CRM_ORIGIN
): void {
	window.dispatchEvent(
		new MessageEvent('message', {
			origin,
			data,
			source: iframe.contentWindow
		})
	);
}

export function makeMount(id = 'help'): HTMLElement {
	const el = document.createElement('div');
	el.id = id;
	document.body.appendChild(el);
	return el;
}

export function resetDom(): void {
	document.body.innerHTML = '';
	document.head.innerHTML = '';
}

export function flush(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}
