// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHelpCenter } from '../src/client.js';
import type { HelpCenterClient, HelpCenterInstance, HelpCenterPortal } from '../src/types.js';
import {
	LOADER_URL,
	installFakeLoader,
	makeMount,
	postFromEmbed,
	resetDom,
	type FakeLoader
} from './helpers/fake-loader.js';

/**
 * Several trees of one portal on one page. Each tree is its own loader instance, so what
 * happens to one must never leak into another: readiness, timeouts, messages, credential
 * calls, reload and destroy are all per tree.
 */
describe('several trees of one portal keep separate state', () => {
	let fake: FakeLoader;
	let client: HelpCenterClient;
	let portal: HelpCenterPortal;
	let faq: HelpCenterInstance;
	let guides: HelpCenterInstance;

	beforeEach(async () => {
		vi.useFakeTimers();
		resetDom();
		fake = installFakeLoader();
		client = createHelpCenter({ loaderUrl: LOADER_URL });
		portal = client.portal({
			tenantSlug: 'acme',
			portalId: 'support',
			token: () => 'shared',
			readyTimeoutMs: 5000
		});
		[faq, guides] = await Promise.all([
			portal.render({ treeId: 'faq', mount: makeMount('faq'), readyTimeoutMs: 1000 }),
			portal.render({ treeId: 'guides', mount: makeMount('guides') })
		]);
	});
	afterEach(() => {
		client.destroyAll();
		fake.uninstall();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('gives each tree its own loader instance, iframe and container', () => {
		expect(faq.id).not.toBe(guides.id);
		expect(faq.iframe).not.toBe(guides.iframe);
		expect(faq.container).not.toBe(guides.container);
		expect(faq.iframe.getAttribute('src')).toContain('/embed/acme/support/faq?');
		expect(guides.iframe.getAttribute('src')).toContain('/embed/acme/support/guides?');
		expect(fake.registry.size).toBe(2);
		expect(fake.scripts).toHaveLength(1);
	});

	it('moves only the tree whose embed reported ready', () => {
		const faqReady = vi.fn();
		const guidesReady = vi.fn();
		faq.on('ready', faqReady);
		guides.on('ready', guidesReady);

		postFromEmbed(faq.iframe, { type: 'HC_EMBED_READY', instanceId: faq.id });
		expect(faq.state).toBe('ready');
		expect(guides.state).toBe('mounted');
		expect(faqReady).toHaveBeenCalledTimes(1);
		expect(guidesReady).not.toHaveBeenCalled();

		postFromEmbed(guides.iframe, { type: 'HC_EMBED_READY', instanceId: guides.id });
		expect(guides.state).toBe('ready');
		expect(guidesReady).toHaveBeenCalledTimes(1);
		expect(faqReady).toHaveBeenCalledTimes(1);
	});

	it('drops a message that carries one tree’s id but comes from the other tree’s iframe', () => {
		const message = vi.fn();
		faq.on('message', message);
		guides.on('message', message);
		postFromEmbed(guides.iframe, { type: 'HC_EMBED_READY', instanceId: faq.id });
		postFromEmbed(faq.iframe, { type: 'HC_EMBED_READY', instanceId: guides.id });
		expect(message).not.toHaveBeenCalled();
		expect(faq.state).toBe('mounted');
		expect(guides.state).toBe('mounted');
	});

	it('times out each tree on its own clock', async () => {
		const faqTimeout = vi.fn();
		const guidesTimeout = vi.fn();
		faq.on('timeout', faqTimeout);
		guides.on('timeout', guidesTimeout);
		await vi.advanceTimersByTimeAsync(1000);
		expect(faq.state).toBe('timed-out');
		expect(guides.state).toBe('mounted');
		expect(faqTimeout).toHaveBeenCalledWith({ waitedMs: 1000 });
		expect(guidesTimeout).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(4000);
		expect(guides.state).toBe('timed-out');
		expect(guidesTimeout).toHaveBeenCalledWith({ waitedMs: 5000 });
	});

	it('routes a refresh request to the tree that sent it', () => {
		const faqRefresh = vi.fn();
		const guidesRefresh = vi.fn();
		faq.on('refresh-requested', faqRefresh);
		guides.on('refresh-requested', guidesRefresh);
		postFromEmbed(guides.iframe, { type: 'HC_TOKEN_REFRESH_REQUEST', instanceId: guides.id });
		expect(guidesRefresh).toHaveBeenCalledTimes(1);
		expect(faqRefresh).not.toHaveBeenCalled();
	});

	it('reports a credential call on the tree whose wrapper the loader invoked', async () => {
		const faqEvents = vi.fn();
		const guidesEvents = vi.fn();
		faq.on('credential-resolved', faqEvents);
		guides.on('credential-resolved', guidesEvents);
		const renders = fake.calls.filter((c) => c[0] === 'render');
		const guidesOptions = renders.find(
			(c) => (c[1] as { treeId: string }).treeId === 'guides'
		)?.[1] as { token: () => Promise<string | null> };
		await guidesOptions.token();
		expect(guidesEvents).toHaveBeenCalledWith({
			step: 'token',
			durationMs: expect.any(Number),
			hasValue: true
		});
		expect(faqEvents).not.toHaveBeenCalled();
	});

	it('reloads one tree without touching the other', async () => {
		postFromEmbed(faq.iframe, { type: 'HC_EMBED_READY', instanceId: faq.id });
		postFromEmbed(guides.iframe, { type: 'HC_EMBED_READY', instanceId: guides.id });
		const guidesSrc = guides.iframe.getAttribute('src');
		const setGuidesSrc = vi.spyOn(guides.iframe, 'setAttribute');
		await faq.reload();
		expect(faq.state).toBe('mounted');
		expect(guides.state).toBe('ready');
		expect(setGuidesSrc).not.toHaveBeenCalled();
		expect(guides.iframe.getAttribute('src')).toBe(guidesSrc);
	});

	it('destroys one tree while the other keeps receiving messages', () => {
		const guidesReady = vi.fn();
		guides.on('ready', guidesReady);
		faq.destroy();
		expect(faq.state).toBe('destroyed');
		expect(guides.state).toBe('mounted');
		expect(document.querySelectorAll('iframe')).toHaveLength(1);
		expect(portal.instances).toEqual([guides]);
		expect(portal.getInstance('faq')).toBeUndefined();
		expect(fake.registry.has(guides.id)).toBe(true);

		postFromEmbed(guides.iframe, { type: 'HC_EMBED_READY', instanceId: guides.id });
		expect(guides.state).toBe('ready');
		expect(guidesReady).toHaveBeenCalledTimes(1);
	});

	it('lets a host act on one tree by id without keeping its own map', () => {
		const target = portal.getInstance('guides');
		expect(target).toBe(guides);
		target?.destroy();
		expect(guides.state).toBe('destroyed');
		expect(faq.state).toBe('mounted');
		expect(client.getInstances({ treeId: 'guides' })).toEqual([]);
		expect(client.getInstances({ portalId: 'support' })).toEqual([faq]);
	});

	it('renders the same tree twice in two containers as two independent instances', async () => {
		const again = await portal.render({ treeId: 'faq', mount: makeMount('faq-2') });
		expect(again.id).not.toBe(faq.id);
		expect(portal.getInstances('faq')).toEqual([faq, again]);
		postFromEmbed(again.iframe, { type: 'HC_EMBED_READY', instanceId: again.id });
		expect(again.state).toBe('ready');
		expect(faq.state).toBe('mounted');
	});
});
