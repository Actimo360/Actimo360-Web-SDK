import { expect, test, type Frame, type Page } from '@playwright/test';
import { SERVER_ORIGINS } from '../src/constants';

/** The mock Help Center server that e2e/server.mjs starts on a second origin. */
const MOCK = 'http://localhost:4174';
/** The test server. Its address is answered by the mock, so no test reaches the real one. */
const SERVER = SERVER_ORIGINS.dev;
const ids = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };

interface EmbedState {
	contexts: Record<string, unknown>[];
	context: Record<string, unknown> | null;
	refresh: Record<string, unknown> | null;
	hostOrigin: string | null;
}

declare global {
	interface Window {
		sdkReady?: boolean;
		sdk: typeof import('../src/index.js');
		Actimo360SDK: typeof import('../src/index.js');
		hc: import('../src/index.js').HelpCenter;
		hc2: import('../src/index.js').HelpCenter;
		__events: string[];
		__embed?: EmbedState;
	}
}

async function open(page: Page): Promise<void> {
	await page.goto('/host.html');
	await page.waitForFunction(() => window.sdkReady === true);
	await page.evaluate(() => {
		window.__events = [];
	});
}

/** Creates `window.hc` on the test server and records its events. */
async function create(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
	await page.evaluate(
		(helpCenterIds) => {
			window.hc = new window.sdk.Actimo360({ env: 'dev' })
				.helpCenter(helpCenterIds)
				.on('ready', () => window.__events.push('ready'))
				.on('error', (error) => window.__events.push(`error:${error.code}`));
		},
		{ ...ids, ...extra }
	);
}

/** The Help Center page inside the mount, once it has its context. */
async function embed(page: Page, mount = '#help', contexts = 1): Promise<Frame> {
	const handle = await page.waitForSelector(`${mount} iframe`);
	await expect
		.poll(async () => {
			const frame = await handle.contentFrame();
			return frame?.evaluate(() => window.__embed?.contexts.length ?? 0).catch(() => 0);
		})
		.toBeGreaterThanOrEqual(contexts);
	const frame = await handle.contentFrame();
	if (!frame) throw new Error('no frame');
	return frame;
}

const state = (frame: Frame): Promise<EmbedState> => frame.evaluate(() => window.__embed!);

test.beforeEach(async ({ page }) => {
	// The mock plays both built-in servers.
	for (const origin of Object.values(SERVER_ORIGINS)) {
		await page.route(`${origin}/**`, async (route) => {
			const url = route.request().url().replace(origin, MOCK);
			await route.fulfill({ response: await page.request.get(url) });
		});
	}
	await open(page);
});

test('shows the Help Center and tells the page who the customer is', async ({ page }) => {
	await create(page);
	await page.evaluate(() => {
		window.hc
			.user({ email: 'alex@example.com', name: 'Alex' })
			.addCategoryTags('vip', 'web-portal')
			.addFilterTags('billing')
			.token('token-text')
			.refreshToken(async () => 'refresh-fn')
			.formInitializers({ subject: 'Hello' })
			.mount('#help')
			.render();
	});
	const frame = await embed(page);
	const url = new URL(frame.url());
	expect(url.origin).toBe(SERVER);
	expect(url.pathname).toBe('/embed/acme/support/faq');
	expect(url.searchParams.getAll('tags[]')).toEqual(['billing']);
	expect(url.searchParams.get('visibility')).toBe('authenticated');

	const embedState = await state(frame);
	expect(embedState.hostOrigin).toBe('http://localhost:4173');
	expect(embedState.context).toEqual({
		token: 'token-text',
		refreshToken: 'refresh-fn',
		user: { email: 'alex@example.com', name: 'Alex' },
		filterTags: ['billing'],
		categoryTags: ['vip', 'web-portal'],
		formInitializers: { subject: 'Hello' }
	});
	expect(await page.evaluate(() => [window.hc.state, window.__events])).toEqual([
		'ready',
		['ready']
	]);
});

test('shows a guest when no user is given', async ({ page }) => {
	await create(page);
	await page.evaluate(() => window.hc.render().mount(document.querySelector('#help')!));
	const frame = await embed(page);
	expect(new URL(frame.url()).searchParams.get('visibility')).toBe('public');
	expect((await state(frame)).context).toEqual({
		token: null,
		refreshToken: null,
		user: null,
		filterTags: [],
		categoryTags: [],
		formInitializers: {}
	});
});

test('replaces the user and the ticket tags without reloading the page', async ({ page }) => {
	await create(page);
	await page.evaluate(() => {
		window.hc.user({ email: 'alex@example.com', phone: '+8801000000000' }).token('alex-token');
		window.hc.mount('#help').render();
	});
	const frame = await embed(page);
	const address = frame.url();

	await page.evaluate(() => {
		window.hc.user({ email: 'sam@example.com' }).addCategoryTags('vip');
	});
	await embed(page, '#help', 2);
	expect(frame.url()).toBe(address);
	const embedState = await state(frame);
	expect(embedState.contexts).toHaveLength(2);
	expect(embedState.context).toMatchObject({
		token: null,
		user: { email: 'sam@example.com' },
		filterTags: [],
		categoryTags: ['vip']
	});
});

test('reloads the page once when the topic tags change', async ({ page }) => {
	await create(page);
	await page.evaluate(() => window.hc.mount('#help').render());
	const first = await embed(page);
	const address = first.url();

	await page.evaluate(() => {
		window.hc.addFilterTags('billing').addFilterTags('orders').removeFilterTags('orders');
	});
	await expect
		.poll(async () => await page.$eval('#help iframe', (el) => (el as HTMLIFrameElement).src))
		.not.toBe(address);
	const frame = await embed(page);
	expect(new URL(frame.url()).searchParams.getAll('tags[]')).toEqual(['billing']);
	expect((await state(frame)).contexts).toHaveLength(1);
	expect(await page.locator('#help iframe').count()).toBe(1);
	expect(await page.evaluate(() => window.__events)).toEqual(['ready', 'ready']);
});

test('reloads into the signed-in view when a guest logs in', async ({ page }) => {
	await create(page);
	await page.evaluate(() => window.hc.mount('#help').render());
	await embed(page);
	await page.evaluate(() => window.hc.user({ externalId: 'u1' }));
	await expect
		.poll(async () => await page.$eval('#help iframe', (el) => (el as HTMLIFrameElement).src))
		.toContain('visibility=authenticated');
	const frame = await embed(page);
	expect((await state(frame)).context).toMatchObject({ user: { externalId: 'u1' } });
});

test('answers a token refresh request from the page', async ({ page }) => {
	await create(page, { treeId: 'refresh' });
	await page.evaluate(() => {
		window.hc
			.token('old')
			.onRefreshToken(async () => 'fresh')
			.mount('#help')
			.render();
	});
	const frame = await embed(page);
	await expect.poll(async () => (await state(frame)).refresh).not.toBeNull();
	expect((await state(frame)).refresh).toMatchObject({
		type: 'HC_TOKEN_REFRESH_RESPONSE',
		payload: { token: 'fresh' }
	});
});

test('tells the page when there is no way to renew the token', async ({ page }) => {
	await create(page, { treeId: 'refresh' });
	await page.evaluate(() => window.hc.mount('#help').render());
	const frame = await embed(page);
	await expect.poll(async () => (await state(frame)).refresh).not.toBeNull();
	expect((await state(frame)).refresh).toMatchObject({
		type: 'HC_TOKEN_REFRESH_FAILED',
		error: 'NO_REFRESH_HANDLER'
	});
	expect(await page.evaluate(() => window.__events)).toEqual(['ready', 'error:CREDENTIAL_FAILED']);
});

test('gives the same Help Center for the same ids, and tells its destroy listeners', async ({
	page
}) => {
	await create(page);
	const result = await page.evaluate((helpCenterIds) => {
		const again = new window.sdk.Actimo360({ env: 'dev' }).helpCenter(helpCenterIds);
		const same = again === window.hc;
		window.hc.on('destroy', () => window.__events.push('destroy'));
		window.hc.destroy();
		const fresh = new window.sdk.Actimo360({ env: 'dev' }).helpCenter(helpCenterIds);
		const isNew = fresh !== window.hc;
		fresh.destroy();
		return [same, isNew, window.__events];
	}, ids);
	expect(result).toEqual([true, true, ['destroy']]);
});

test('unmount() remembers the settings and destroy() forgets them', async ({ page }) => {
	await create(page);
	await page.evaluate(() => window.hc.addCategoryTags('vip').mount('#help').render());
	await embed(page);

	await page.evaluate(() => window.hc.unmount());
	expect(await page.locator('#help iframe').count()).toBe(0);
	expect(await page.evaluate(() => window.hc.state)).toBe('idle');

	await page.evaluate(() => window.hc.render());
	expect((await state(await embed(page))).context).toMatchObject({ categoryTags: ['vip'] });

	await page.evaluate(() => {
		window.hc.destroy();
	});
	expect(await page.locator('#help iframe').count()).toBe(0);
	expect(await page.evaluate(() => window.hc.state)).toBe('destroyed');

	await create(page);
	await page.evaluate(() => window.hc.mount('#help').render());
	expect((await state(await embed(page))).context).toMatchObject({ categoryTags: [] });
});

test('moves to another place when mount() is called again', async ({ page }) => {
	await create(page);
	await page.evaluate(() => window.hc.user({ email: 'alex@example.com' }).mount('#help').render());
	await embed(page);
	await page.evaluate(() => window.hc.mount('#help2'));
	expect(await page.locator('#help iframe').count()).toBe(0);
	expect((await state(await embed(page, '#help2'))).context).toMatchObject({
		user: { email: 'alex@example.com' }
	});
});

test('stays in "loading" while the page has not said it opened', async ({ page }) => {
	await create(page, { treeId: 'silent' });
	await page.evaluate(() => window.hc.mount('#help').render());
	await page.waitForSelector('#help iframe');
	await page.waitForTimeout(500);
	expect(await page.evaluate(() => [window.hc.state, window.__events])).toEqual(['loading', []]);
});

test('throws errors the app can act on', async ({ page }) => {
	const codes = await page.evaluate(() => {
		const { Actimo360, isHelpCenterError } = window.sdk;
		const code = (run: () => unknown): string => {
			try {
				run();
				return 'no error';
			} catch (error) {
				return isHelpCenterError(error) ? error.code : 'other';
			}
		};
		const actimo360 = new Actimo360({ env: 'dev' });
		return [
			code(() => new Actimo360({ env: 'staging' } as never)),
			code(() => actimo360.helpCenter({ tenantSlug: 'acme' } as never)),
			code(() =>
				actimo360
					.helpCenter({ tenantSlug: 'a', portalId: 'b', treeId: 'c' })
					.user({ externalId: 42 } as never)
			),
			code(() =>
				actimo360
					.helpCenter({ tenantSlug: 'a', portalId: 'b', treeId: 'c' })
					.mount('#missing')
					.render()
			)
		];
	});
	expect(codes).toEqual([
		'INVALID_CONFIG',
		'INVALID_OPTIONS',
		'INVALID_OPTIONS',
		'MOUNT_NOT_FOUND'
	]);
});

test('two Help Centers of one portal share no user, token or tag', async ({ page }) => {
	// Same tenant and portal, two trees, as a page with two Help Centers has.
	await page.evaluate((helpCenterIds) => {
		const actimo360 = new window.sdk.Actimo360({ env: 'dev' });
		window.hc = actimo360.helpCenter(helpCenterIds).mount('#help').render();
		window.hc2 = actimo360
			.helpCenter({ ...helpCenterIds, treeId: 'orders' })
			.mount('#help2')
			.render();
	}, ids);
	let left = await embed(page, '#help');
	let right = await embed(page, '#help2');
	expect((await state(left)).context).toMatchObject({ user: null });
	expect((await state(right)).context).toMatchObject({ user: null });

	/** Logging in or out reloads only that side, so wait for its new address before reading it. */
	const afterReload = async (mount: string, visibility: string): Promise<Frame> => {
		await expect
			.poll(async () => await page.$eval(`${mount} iframe`, (el) => (el as HTMLIFrameElement).src))
			.toContain(`visibility=${visibility}`);
		return embed(page, mount);
	};

	// The token comes after the user: a new user forgets the old user's token.
	await page.evaluate(() => {
		window.hc
			.user({ email: 'alex@example.com', name: 'Alex' })
			.token('alex-demo-token')
			.addCategoryTags('left-tag');
	});
	left = await afterReload('#help', 'authenticated');
	expect((await state(left)).context).toMatchObject({
		user: { email: 'alex@example.com' },
		token: 'alex-demo-token',
		categoryTags: ['left-tag']
	});
	expect((await state(right)).context).toEqual({
		token: null,
		refreshToken: null,
		user: null,
		filterTags: [],
		categoryTags: [],
		formInitializers: {}
	});

	await page.evaluate(() => {
		window.hc2.user({ email: 'sam@example.com', name: 'Sam' }).token('sam-demo-token');
	});
	right = await afterReload('#help2', 'authenticated');
	expect((await state(right)).context).toMatchObject({ token: 'sam-demo-token' });
	expect(JSON.stringify((await state(right)).context)).not.toMatch(/alex|left-tag/);
	expect(JSON.stringify((await state(left)).context)).not.toMatch(/sam/);

	await page.evaluate(() => window.hc.user(null));
	left = await afterReload('#help', 'public');
	expect((await state(left)).context).toMatchObject({ user: null, token: null });
	expect(JSON.stringify((await state(left)).context)).not.toContain('alex');
	expect(JSON.stringify((await state(right)).context)).toContain('sam-demo-token');

	// Nothing about a customer stays behind in the app's own storage or address.
	const kept = await page.evaluate(
		() =>
			JSON.stringify([
				Object.entries(localStorage),
				Object.entries(sessionStorage),
				document.cookie
			]) + location.href
	);
	expect(kept).not.toMatch(/alex|sam-|token/);
});

test('a reload adds no step to the Back button', async ({ page }) => {
	await create(page);
	await page.evaluate(() => window.hc.mount('#help').render());
	await embed(page);
	const before = await page.evaluate(() => history.length);
	await page.evaluate(() => window.hc.addFilterTags('billing'));
	await expect(page.locator('#help iframe')).toHaveAttribute('src', /billing/);
	await embed(page);
	expect(await page.evaluate(() => history.length)).toBe(before);
});

test('shows again when an app page opens twice without unmount()', async ({ page }) => {
	await create(page);
	await page.evaluate(() => window.hc.addCategoryTags('vip').mount('#help').render());
	await embed(page);
	await page.evaluate(() => {
		const old = document.querySelector('#help');
		const fresh = document.createElement('div');
		fresh.id = 'help';
		fresh.className = 'mount';
		old?.replaceWith(fresh);
	});
	await create(page);
	await page.evaluate(() => window.hc.mount('#help').render());
	expect((await state(await embed(page))).context).toMatchObject({ categoryTags: ['vip'] });
});

test('uses the live server when no env is given', async ({ page }) => {
	await page.evaluate((helpCenterIds) => {
		window.hc = new window.sdk.Actimo360()
			.helpCenter(helpCenterIds)
			.on('ready', () => window.__events.push('ready'))
			.user({ email: 'alex@example.com' })
			.mount('#help')
			.render();
	}, ids);
	const frame = await embed(page);
	expect(new URL(frame.url()).origin).toBe(SERVER_ORIGINS.prod);
	expect((await state(frame)).context?.user).toEqual({ email: 'alex@example.com' });
	expect(await page.evaluate(() => [window.hc.state, window.__events])).toEqual([
		'ready',
		['ready']
	]);
});

test('works from a plain script tag, as a CDN serves it', async ({ page }) => {
	await page.goto('/e2e/fixtures/host-global.html');
	const globalsBefore = await page.evaluate(() => [
		Object.keys(window.Actimo360SDK).sort(),
		'HelpCenter' in window
	]);
	expect(globalsBefore).toEqual([
		['Actimo360', 'HelpCenterError', 'isHelpCenterError', 'isHelpCenterSupported'],
		false
	]);
	await page.evaluate((helpCenterIds) => {
		window.__events = [];
		window.hc = new window.Actimo360SDK.Actimo360({ env: 'dev' })
			.helpCenter(helpCenterIds)
			.on('ready', () => window.__events.push('ready'))
			.user({ email: 'alex@example.com' })
			.mount('#help')
			.render();
	}, ids);
	const frame = await embed(page);
	expect(new URL(frame.url()).origin).toBe(SERVER);
	expect((await state(frame)).context?.user).toEqual({ email: 'alex@example.com' });
	expect(await page.evaluate(() => [window.hc.state, window.__events])).toEqual([
		'ready',
		['ready']
	]);
});
