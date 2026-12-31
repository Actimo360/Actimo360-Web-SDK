import { vi } from 'vitest';
import { Actimo360 } from '../../src/index.js';
import type { HelpCenter, HelpCenterIds } from '../../src/index.js';
import { SERVER_ORIGINS } from '../../src/constants.js';

/** The test server. jsdom never loads the iframe, so no test reaches it. */
export const SERVER = SERVER_ORIGINS.dev;
export const ids: HelpCenterIds = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };

const created: HelpCenter[] = [];

/** A Help Center on the test server. `cleanup()` destroys it. */
export function helpCenter(extra: Partial<HelpCenterIds> = {}): HelpCenter {
	const made = new Actimo360({ env: 'dev' }).helpCenter({ ...ids, ...extra });
	created.push(made);
	return made;
}

/** Help Centers live in a page-wide registry, so every test must destroy its own. */
export function cleanup(): void {
	for (const made of created.splice(0)) made.destroy();
	document.body.innerHTML = '';
}

export function makeMount(id = 'help'): HTMLElement {
	const el = document.createElement('div');
	el.id = id;
	document.body.appendChild(el);
	return el;
}

export function frameIn(mount: Element): HTMLIFrameElement {
	const iframe = mount.querySelector('iframe');
	if (!iframe) throw new Error('no iframe in the mount');
	return iframe;
}

export function addressOf(iframe: HTMLIFrameElement): URL {
	return new URL(iframe.src);
}

export function instanceIdOf(iframe: HTMLIFrameElement): string {
	return addressOf(iframe).searchParams.get('instanceId') ?? '';
}

export interface SentMessage {
	type: string;
	instanceId: string;
	payload?: Record<string, unknown>;
	error?: string;
	detail?: string;
}

/** Records what the SDK posts into the iframe, and the origin each message was sent to. */
export function watch(iframe: HTMLIFrameElement): { sent: SentMessage[]; origins: string[] } {
	const target = iframe.contentWindow;
	if (!target) throw new Error('the iframe has no window');
	const sent: SentMessage[] = [];
	const origins: string[] = [];
	vi.spyOn(target, 'postMessage').mockImplementation(((message: SentMessage, origin: string) => {
		sent.push(message);
		origins.push(origin);
	}) as never);
	return { sent, origins };
}

/** Sends a message to the host window as the Help Center page inside `iframe` would. */
export function fromPage(
	iframe: HTMLIFrameElement,
	type: string,
	overrides: { origin?: string; instanceId?: string; source?: Window | null } = {}
): void {
	window.dispatchEvent(
		new MessageEvent('message', {
			origin: overrides.origin ?? SERVER,
			data: { type, instanceId: overrides.instanceId ?? instanceIdOf(iframe) },
			source: 'source' in overrides ? overrides.source : iframe.contentWindow
		})
	);
}

/** Lets promises and zero-delay work finish. Needs fake timers. */
export function settle(): Promise<void> {
	return vi.advanceTimersByTimeAsync(0).then(() => undefined);
}
