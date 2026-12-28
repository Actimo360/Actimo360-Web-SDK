import { expect, test, type Page } from '@playwright/test';

const CRM = 'http://localhost:4174';
const LOADER_URL = `${CRM}/sdk/loader.js`;
const base = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };

interface Outcome {
	ok: boolean;
	code?: string | undefined;
	id?: string | undefined;
	state?: string | undefined;
	readyAfterMs?: number | undefined;
}

declare global {
	interface Window {
		sdkReady?: boolean;
		sdk: typeof import('../src/index.js');
		__client?: import('../src/index.js').HelpCenterClient;
		__instances: Record<string, import('../src/index.js').HelpCenterInstance>;
		__inst: (id: string) => import('../src/index.js').HelpCenterInstance;
		__events: string[];
		__embed?: {
			received: { type: string }[];
			context: Record<string, unknown> | null;
			refresh: unknown;
		};
	}
}

async function open(page: Page): Promise<void> {
	await page.goto('/host.html');
	await page.waitForFunction(() => window.sdkReady === true);
	await page.evaluate(() => {
		window.__instances = {};
		window.__events = [];
		window.__inst = (id) => {
			const instance = window.__instances[id];
			if (!instance) throw new Error(`no instance ${id}`);
			return instance;
		};
	});
}

async function render(
	page: Page,
	options: Record<string, unknown>,
	config: Record<string, unknown> = {}
): Promise<Outcome> {
	return page.evaluate(
		async ([options, config, loaderUrl]) => {
			const { createHelpCenter } = window.sdk;
			window.__client ??= createHelpCenter({ loaderUrl, ...config });
			// Credential options arrive as strings from the test; turn markers into functions.
			const opts = { ...options } as Record<string, unknown>;
			for (const key of ['token', 'refreshToken', 'onRefreshToken']) {
				const v = opts[key];
				if (typeof v === 'string' && v.startsWith('fn:')) {
					const value = v.slice(3);
					opts[key] =
						value === 'reject' ? () => Promise.reject(new Error('denied')) : async () => value;
				}
			}
			try {
				const instance = await window.__client.render(opts as never);
				window.__instances[instance.id] = instance;
				for (const ev of [
					'ready',
					'timeout',
					'refresh-requested',
					'credential-resolved',
					'credential-error',
					'destroyed'
				] as const) {
					instance.on(ev, (payload) =>
						window.__events.push(`${instance.id}:${ev}:${JSON.stringify(payload)}`)
					);
				}
				return { ok: true, id: instance.id, state: instance.state };
			} catch (error) {
				return { ok: false, code: (error as { code?: string }).code };
			}
		},
		[options, config, LOADER_URL] as const
	);
}

async function waitForReady(page: Page, id: string, timeoutMs?: number): Promise<Outcome> {
	return page.evaluate(
		async ([id, timeoutMs]) => {
			try {
				const info = await window.__inst(id).waitForReady(timeoutMs ? { timeoutMs } : undefined);
				return { ok: true, state: window.__inst(id).state, readyAfterMs: info.readyAfterMs };
			} catch (error) {
				return {
					ok: false,
					code: (error as { code?: string }).code,
					state: window.__inst(id).state
				};
			}
		},
		[id, timeoutMs] as const
	);
}

function embedFrame(page: Page, id: string) {
	return page.frameLocator(`iframe[src*="instanceId=${id}"]`);
}

test.beforeEach(async ({ page }) => {
	await open(page);
});

test('renders, loads the loader once, and becomes ready across a real origin boundary', async ({
	page
}) => {
	const first = await render(page, { ...base, mount: '#help' });
	expect(first.ok).toBe(true);
	const ready = await waitForReady(page, first.id!);
	expect(ready).toMatchObject({ ok: true, state: 'ready' });

	await expect(page.locator('#help iframe')).toHaveCount(1);
	await expect(page.locator('script#hc-loader-script')).toHaveCount(1);
	await expect(page.locator('#help iframe')).toHaveAttribute(
		'src',
		new RegExp(`^${CRM}/embed/acme/support/faq\\?`)
	);
	await expect(embedFrame(page, first.id!).locator('#log')).toContainText('"token":null');
});

test('sends the host token, user and tags to the embed through the loader handshake', async ({
	page
}) => {
	const out = await render(page, {
		...base,
		mount: '#help',
		token: 'fn:access-123',
		refreshToken: 'refresh-456',
		user: { id: 7 },
		filterTags: ['a', 'b'],
		categoryTags: ['c'],
		formInitializers: { account: 'x' }
	});
	expect(out.ok).toBe(true);
	await waitForReady(page, out.id!);
	await expect(page.locator('#help iframe')).toHaveAttribute('src', /visibility=authenticated/);
	await expect(page.locator('#help iframe')).toHaveAttribute('src', /tags%5B%5D=a&tags%5B%5D=b/);

	const log = embedFrame(page, out.id!).locator('#log');
	await expect(log).toContainText('"token":"access-123"');
	await expect(log).toContainText('"refreshToken":"refresh-456"');
	await expect(log).toContainText('"user":{"id":7}');
	await expect(log).toContainText('"categoryTags":["c"]');
	await expect(log).toContainText('"formInitializers":{"account":"x"}');

	await expect
		.poll(() => page.evaluate(() => window.__events))
		.toContainEqual(expect.stringContaining(`${out.id!}:credential-resolved:{"step":"token"`));
});

test('answers the embed token refresh request through onRefreshToken', async ({ page }) => {
	const out = await render(page, {
		...base,
		treeId: 'refresh',
		mount: '#help',
		onRefreshToken: 'fn:fresh-789'
	});
	expect(out.ok).toBe(true);
	await waitForReady(page, out.id!);
	const frame = page.frameLocator('#help iframe');
	await expect
		.poll(() => frame.locator('body').evaluate(() => JSON.stringify(window.__embed?.refresh)))
		.toContain('"token":"fresh-789"');
	await expect
		.poll(() => page.evaluate(() => window.__events))
		.toContainEqual(expect.stringContaining(`${out.id!}:refresh-requested`));
});

test('reports a rejected refresh to the embed and emits credential-error', async ({ page }) => {
	const out = await render(page, {
		...base,
		treeId: 'refresh',
		mount: '#help',
		onRefreshToken: 'fn:reject'
	});
	await waitForReady(page, out.id!);
	const frame = page.frameLocator('#help iframe');
	await expect
		.poll(() => frame.locator('body').evaluate(() => JSON.stringify(window.__embed?.refresh)))
		.toContain('RENEWAL_REJECTED');
	await expect
		.poll(() => page.evaluate(() => window.__events))
		.toContainEqual(
			expect.stringContaining(`${out.id!}:credential-error:{"step":"onRefreshToken"`)
		);
});

test('supports two instances on one page and destroys each independently', async ({ page }) => {
	const a = await render(page, { ...base, mount: '#help' });
	const b = await render(page, { ...base, treeId: 'guides', mount: '#help2' });
	expect(a.ok && b.ok).toBe(true);
	expect(a.id).not.toBe(b.id);
	await waitForReady(page, a.id!);
	await waitForReady(page, b.id!);
	await expect(page.locator('iframe')).toHaveCount(2);

	await page.evaluate((id) => {
		window.__inst(id).destroy();
	}, a.id!);
	await expect(page.locator('#help iframe')).toHaveCount(0);
	await expect(page.locator('#help2 iframe')).toHaveCount(1);
	expect(await page.evaluate(() => window.__client!.instances.length)).toBe(1);
	await expect
		.poll(() => page.evaluate(() => window.__events))
		.toContainEqual(`${a.id!}:destroyed:{"reason":"destroy"}`);
});

test('renders several trees of one portal with shared defaults and separate state', async ({
	page
}) => {
	const out = await page.evaluate(async (loaderUrl) => {
		const { createHelpCenter } = window.sdk;
		window.__client ??= createHelpCenter({ loaderUrl });
		const portal = window.__client.portal({
			tenantSlug: 'acme',
			portalId: 'support',
			user: { id: 7 },
			token: async () => 'portal-token'
		});
		const [faq, guides] = await Promise.all([
			portal.render({ treeId: 'faq', mount: '#help' }),
			portal.render({ treeId: 'guides', mount: '#help2', filterTags: ['g'] })
		]);
		window.__instances[faq.id] = faq;
		window.__instances[guides.id] = guides;
		for (const instance of [faq, guides]) {
			instance.on('destroyed', ({ reason }) =>
				window.__events.push(`${instance.id}:destroyed:${reason}`)
			);
		}
		return {
			faq: faq.id,
			guides: guides.id,
			count: portal.instances.length,
			byTree: portal.getInstance('guides')?.id,
			filtered: window.__client.getInstances({ treeId: 'faq' }).map((i) => i.id)
		};
	}, LOADER_URL);
	expect(out.faq).not.toBe(out.guides);
	expect(out.count).toBe(2);
	expect(out.byTree).toBe(out.guides);
	expect(out.filtered).toEqual([out.faq]);
	await expect(page.locator('script#hc-loader-script')).toHaveCount(1);

	// Both trees share the portal's user and token; only guides carries the tree-level tag.
	expect((await waitForReady(page, out.faq)).ok).toBe(true);
	expect((await waitForReady(page, out.guides)).ok).toBe(true);
	await expect(page.locator('#help iframe')).toHaveAttribute(
		'src',
		/\/embed\/acme\/support\/faq\?.*visibility=authenticated/
	);
	await expect(page.locator('#help iframe')).not.toHaveAttribute('src', /tags%5B%5D/);
	await expect(page.locator('#help2 iframe')).toHaveAttribute(
		'src',
		/\/embed\/acme\/support\/guides\?.*tags%5B%5D=g.*visibility=authenticated/
	);
	await expect(embedFrame(page, out.faq).locator('#log')).toContainText('"token":"portal-token"');
	await expect(embedFrame(page, out.guides).locator('#log')).toContainText(
		'"token":"portal-token"'
	);

	// Destroying one tree leaves the other ready and listed.
	const after = await page.evaluate(
		([faqId, guidesId]) => {
			window.__inst(faqId).destroy();
			const portal = window.__client!.portal({ tenantSlug: 'acme', portalId: 'support' });
			return {
				ids: portal.instances.map((i) => i.id),
				guidesState: window.__inst(guidesId).state,
				faqState: window.__inst(faqId).state
			};
		},
		[out.faq, out.guides] as const
	);
	expect(after).toEqual({ ids: [out.guides], guidesState: 'ready', faqState: 'destroyed' });
	await expect(page.locator('#help iframe')).toHaveCount(0);
	await expect(page.locator('#help2 iframe')).toHaveCount(1);

	// portal.destroyAll() clears what is left of this portal only.
	await page.evaluate(() => {
		window.__client!.portal({ tenantSlug: 'acme', portalId: 'support' }).destroyAll();
	});
	await expect(page.locator('iframe')).toHaveCount(0);
	await expect
		.poll(() => page.evaluate(() => window.__events))
		.toContainEqual(`${out.guides}:destroyed:destroyAll`);
});

test('renders through the fluent chain and delivers every value to the embed', async ({ page }) => {
	const id = await page.evaluate(async (loaderUrl) => {
		const instance = await window.sdk
			.initActimo360({ loaderUrl })
			.getHelpCenter('acme', 'support', 'refresh')
			.withFilterTags('a')
			.withFilterTags('b')
			.withTicketTags('vip')
			.withUser({ id: 7 })
			.withFormInitializers({ account: 'x' })
			.withTokenAsync(async () => 'access-1')
			.withRefreshToken('refresh-1')
			.withOnRefreshTokenAsync(async () => 'access-2')
			.render('#help');
		window.__instances[instance.id] = instance;
		return instance.id;
	}, LOADER_URL);
	expect((await waitForReady(page, id)).ok).toBe(true);
	await expect(page.locator('#help iframe')).toHaveAttribute(
		'src',
		/\/embed\/acme\/support\/refresh\?.*tags%5B%5D=a&tags%5B%5D=b.*visibility=authenticated/
	);
	const log = embedFrame(page, id).locator('#log');
	await expect(log).toContainText('"token":"access-1"');
	await expect(log).toContainText('"refreshToken":"refresh-1"');
	await expect(log).toContainText('"user":{"id":7}');
	await expect(log).toContainText('"categoryTags":["vip"]');
	await expect(log).toContainText('"formInitializers":{"account":"x"}');
	const frame = page.frames().find((f) => f.url().includes(id))!;
	await expect
		.poll(() => frame.evaluate(() => window.__embed?.refresh))
		.toMatchObject({ type: 'HC_TOKEN_REFRESH_RESPONSE', payload: { token: 'access-2' } });
});

test('the fluent example page renders and becomes ready', async ({ page }) => {
	await page.goto('/examples/fluent/index.html');
	await expect(page.locator('#status')).toHaveText('ready');
	await expect(page.locator('#help-center iframe')).toHaveAttribute('src', /tags%5B%5D=billing/);
});

test('rejects a second mount in the same container and replaces it on request', async ({
	page
}) => {
	const a = await render(page, { ...base, mount: '#help' });
	const dup = await render(page, { ...base, mount: '#help' });
	expect(dup).toEqual({ ok: false, code: 'ALREADY_MOUNTED' });
	const b = await render(page, { ...base, treeId: 'other', mount: '#help', onExisting: 'replace' });
	expect(b.ok).toBe(true);
	await expect(page.locator('#help iframe')).toHaveCount(1);
	await expect(page.locator('#help iframe')).toHaveAttribute(
		'src',
		/\/embed\/acme\/support\/other\?/
	);
	expect(await page.evaluate((id) => window.__inst(id).state, a.id!)).toBe('destroyed');
});

test('times out when the embed never reports ready, then recovers after reload', async ({
	page
}) => {
	const out = await render(page, {
		...base,
		treeId: 'silent',
		mount: '#help',
		readyTimeoutMs: 500
	});
	expect(out.ok).toBe(true);
	const timedOut = await waitForReady(page, out.id!);
	expect(timedOut).toMatchObject({ ok: false, code: 'READY_TIMEOUT', state: 'timed-out' });
	await expect
		.poll(() => page.evaluate(() => window.__events))
		.toContainEqual(`${out.id!}:timeout:{"waitedMs":500}`);

	// Point the same iframe at a talkative embed and reload: the loader must handle the repeat ready.
	await page.evaluate((id) => {
		const iframe = window.__inst(id).iframe;
		iframe.setAttribute(
			'src',
			iframe.getAttribute('src')!.replace('/embed/acme/support/silent', '/embed/acme/support/faq')
		);
	}, out.id!);
	await page.evaluate((id) => window.__inst(id).reload(), out.id!);
	const ready = await waitForReady(page, out.id!, 5000);
	expect(ready).toMatchObject({ ok: true, state: 'ready' });
	await expect(embedFrame(page, out.id!).locator('#log')).toContainText('"token":null');
});

test('reports MOUNT_NOT_FOUND without loading the loader', async ({ page }) => {
	const out = await render(page, { ...base, mount: '#nope' });
	expect(out).toEqual({ ok: false, code: 'MOUNT_NOT_FOUND' });
	await expect(page.locator('script#hc-loader-script')).toHaveCount(0);
});

test('reports LOADER_LOAD_FAILED for a 404 loader and recovers when the URL is fixed', async ({
	page
}) => {
	const failed = await page.evaluate(async (crm) => {
		const client = window.sdk.createHelpCenter({
			loaderUrl: `${crm}/sdk/missing.js`,
			loader: { retries: 1, retryDelayMs: 10 }
		});
		try {
			await client.load();
			return 'loaded';
		} catch (error) {
			return `${(error as { code: string }).code}:${client.state}`;
		}
	}, CRM);
	expect(failed).toBe('LOADER_LOAD_FAILED:failed');
	await expect(page.locator('script#hc-loader-script')).toHaveCount(0);
	const out = await render(page, { ...base, mount: '#help' });
	expect(out.ok).toBe(true);
});

test('reports LOADER_INCOMPATIBLE for a script that installs no global', async ({ page }) => {
	const code = await page.evaluate(async (crm) => {
		const client = window.sdk.createHelpCenter({ loaderUrl: `${crm}/sdk/broken.js` });
		try {
			await client.load();
			return 'loaded';
		} catch (error) {
			return (error as { code: string }).code;
		}
	}, CRM);
	expect(code).toBe('LOADER_INCOMPATIBLE');
});

test('attaches to a loader tag the host already placed instead of injecting another', async ({
	page
}) => {
	await page.evaluate((url) => {
		const script = document.createElement('script');
		script.id = 'hc-loader-script';
		script.src = url;
		document.head.appendChild(script);
	}, LOADER_URL);
	const out = await render(page, { ...base, mount: '#help' });
	expect(out.ok).toBe(true);
	await expect(page.locator('script#hc-loader-script')).toHaveCount(1);
	expect((await waitForReady(page, out.id!)).ok).toBe(true);
});

test('never exposes the token in the host DOM, console or beacons', async ({ page, request }) => {
	const logs: string[] = [];
	page.on('console', (msg) => logs.push(msg.text()));
	await request.get(`${CRM}/__beacons`);
	const out = await render(
		page,
		{ ...base, mount: '#help', token: 'fn:SUPER-SECRET' },
		{ debug: true }
	);
	await waitForReady(page, out.id!);
	await expect(embedFrame(page, out.id!).locator('#log')).toContainText('SUPER-SECRET');
	expect(await page.locator('body').innerHTML()).not.toContain('SUPER-SECRET');
	expect(logs.join('\n')).not.toContain('SUPER-SECRET');
	const beacons = await (await request.get(`${CRM}/__beacons`)).json();
	expect(JSON.stringify(beacons)).not.toContain('SUPER-SECRET');
});
