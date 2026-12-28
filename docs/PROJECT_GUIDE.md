# Project guide

How the Actimo360 Web SDK is organised, how it works, and how the payload travels from your
code to the Help Center, in real use and in the tests.

New here? Read sections 1 to 4. Writing a test? Go to section 6.

1. [What the SDK does](#1-what-the-sdk-does)
2. [Folders and files](#2-folders-and-files)
3. [How it works, step by step](#3-how-it-works-step-by-step)
4. [The payload](#4-the-payload)
5. [Ways to pass the payload](#5-ways-to-pass-the-payload)
6. [How the tests pass the payload](#6-how-the-tests-pass-the-payload)
7. [Run it locally](#7-run-it-locally)
8. [Where to make a change](#8-where-to-make-a-change)

## 1. What the SDK does

The CRM (the Actimo360 server) provides a script called `loader.js`. That script puts the Help
Center on a web page inside an iframe. It is hard to use directly: it returns nothing, and it
reports problems only in the console.

This SDK wraps that script. You pass options to one function and get back an object with a
state, events, typed errors and a `destroy()` method.

Four parties are involved:

| Party     | What it is                                         | Where it lives            |
| --------- | -------------------------------------------------- | ------------------------- |
| Host page | Your website or app                                | Your project              |
| SDK       | This package                                       | `src/` in this repository |
| Loader    | The CRM's `loader.js`, defines `window.HelpCenter` | CRM server                |
| Embed     | The Help Center page inside the iframe             | CRM server                |

The SDK never talks to the embed directly. It gives the payload to the loader, and the loader
sends it to the embed.

## 2. Folders and files

```
Actimo360-Web-SDK/
├── src/          the package itself
├── tests/        unit tests, with a fake loader
├── e2e/          tests in real browsers, with a mock CRM
├── examples/     pages you can open and try
├── docs/         design, loader research, upgrade guide, this guide
├── scripts/      checks for the built package
├── .changeset/   notes for the next release
└── dist/         build output, created by `npm run build`, not in git
```

### `src/`: the package

| File                                    | What it defines                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------- |
| [index.ts](../src/index.ts)             | The public entry. Everything a user can import is listed here.                     |
| [types.ts](../src/types.ts)             | All public types: `RenderOptions`, `HelpCenterClient`, `InstanceEvents` and so on. |
| [client.ts](../src/client.ts)           | `createHelpCenter()`, `initActimo360()` and `render()`. The centre of the SDK.     |
| [builder.ts](../src/builder.ts)         | The chained style: `getHelpCenter().withUser().render()`.                          |
| [portal.ts](../src/portal.ts)           | `client.portal()`: several trees that share options.                               |
| [options.ts](../src/options.ts)         | Checks and copies the options.                                                     |
| [loader.ts](../src/loader.ts)           | Adds the loader script to the page once, with retry and timeout.                   |
| [credentials.ts](../src/credentials.ts) | Wraps `token`, `refreshToken` and `onRefreshToken` with a timeout and events.      |
| [instance.ts](../src/instance.ts)       | One rendered Help Center: state, events, `reload()`, `destroy()`.                  |
| [emitter.ts](../src/emitter.ts)         | The small event system behind `instance.on()`.                                     |
| [env.ts](../src/env.ts)                 | Safe access to the browser, so importing on a server does not fail.                |
| [errors.ts](../src/errors.ts)           | `HelpCenterError` and the 13 error codes.                                          |
| [constants.ts](../src/constants.ts)     | Default timeouts, and names fixed by the loader.                                   |

### `tests/`: unit tests

They run in Node with Vitest. No server or network is needed.

| File                                                                                                                    | What it checks                                              |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| [helpers/fake-loader.ts](../tests/helpers/fake-loader.ts)                                                               | Not a test. The fake loader the other tests use.            |
| [client.test.ts](../tests/client.test.ts)                                                                               | `render()`, ready, reload, destroy, credentials.            |
| [builder.test.ts](../tests/builder.test.ts)                                                                             | The chained style.                                          |
| [portal.test.ts](../tests/portal.test.ts), [multi-tree.test.ts](../tests/multi-tree.test.ts)                            | Several trees, shared options, and no mixing between trees. |
| [options.test.ts](../tests/options.test.ts)                                                                             | Option checks and defaults.                                 |
| [loader.test.ts](../tests/loader.test.ts)                                                                               | Script loading, retry, timeout.                             |
| [credentials.test.ts](../tests/credentials.test.ts)                                                                     | Token wrapping and timeout. Values are never logged.        |
| [error-codes.test.ts](../tests/error-codes.test.ts), [errors.test.ts](../tests/errors.test.ts)                          | One scenario for every error code, and the error class.     |
| [edge-cases.test.ts](../tests/edge-cases.test.ts), [review-fixes.test.ts](../tests/review-fixes.test.ts)                | Unusual situations and past fixes.                          |
| [emitter.test.ts](../tests/emitter.test.ts)                                                                             | The event system.                                           |
| [env.test.ts](../tests/env.test.ts), [env-node.test.ts](../tests/env-node.test.ts), [ssr.test.ts](../tests/ssr.test.ts) | Browser detection and safe import on a server.              |

### `e2e/`: browser tests

| File                                                      | Purpose                                                                       |
| --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [sdk.spec.ts](../e2e/sdk.spec.ts)                         | The Playwright tests, run in Chromium, Firefox and WebKit.                    |
| [server.mjs](../e2e/server.mjs)                           | Starts two servers: the host page on port 4173 and the mock CRM on port 4174. |
| [fixtures/host.html](../e2e/fixtures/host.html)           | The host page. It loads the built SDK as `window.sdk`.                        |
| [fixtures/mock-loader.js](../e2e/fixtures/mock-loader.js) | Stands in for the CRM's `loader.js`.                                          |
| [fixtures/embed.html](../e2e/fixtures/embed.html)         | Stands in for the Help Center. It prints the payload it receives.             |

### `examples/`: pages to try

| Folder                                 | Purpose                                  | What it saves in the browser                                                      |
| -------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------- |
| [fluent](../examples/fluent)           | The chained style on one page.           | Nothing                                                                           |
| [plain-html](../examples/plain-html)   | `render(options)` with a sidebar form.   | Nothing                                                                           |
| [react](../examples/react)             | A React app with a `useHelpCenter` hook. | Nothing                                                                           |
| [multi-embed](../examples/multi-embed) | Several Help Centers on one page.        | Rows and height in `localStorage`; loader URL, token and user in `sessionStorage` |
| [playground](../examples/playground)   | An editor with a live preview.           | Code in `localStorage`; loader URL, token and user in `sessionStorage`            |

### Everything else

| Path                              | Purpose                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------- |
| [docs/DESIGN.md](DESIGN.md)       | Why the API looks the way it does.                                               |
| [docs/RESEARCH.md](RESEARCH.md)   | What the CRM's loader really does. The mocks may only copy what is written here. |
| [docs/UPGRADING.md](UPGRADING.md) | Moving from the raw script to the SDK, and between versions.                     |
| [scripts/](../scripts)            | Checks the built package in plain Node, and in new Vite and Next.js apps.        |
| [package.json](../package.json)   | Package name, version, exports and all commands.                                 |

## 3. How it works, step by step

```
 YOUR PAGE                SDK                      LOADER                 EMBED (iframe)
     │                     │                         │                         │
     │ render(payload) ──▶ │ 1. check and copy       │                         │
     │                     │ 2. find mount element   │                         │
     │                     │ 3. add <script> ──────▶ │ runs                    │
     │                     │ 4. HelpCenter('render', payload) ─▶               │
     │                     │                         │ 5. adds iframe ───────▶ │ loads
     │ ◀── instance ────── │ 6. finds the iframe     │                         │
     │                     │    and reads its id     │                         │
     │                     │                         │ ◀── HC_EMBED_READY ──── │ 7.
     │ ◀── 'ready' ─────── │ (also sees the message) │                         │
     │ ◀── token() ─────── │ ◀─ 8. asks for token ── │                         │
     │ ─── "access-1" ───▶ │ ──────────────────────▶ │                         │
     │                     │                         │ ─── HC_SET_CONTEXT ───▶ │ 9. payload
     │                     │                         │                         │    arrives
```

1. **Check and copy.** `resolveRenderOptions()` in `options.ts` checks every value. A wrong one
   gives `INVALID_OPTIONS`. Arrays and objects are copied, so later changes to yours do nothing.
2. **Find the mount.** `resolveMount()` in `client.ts` turns `'#help'` into the element, or
   gives `MOUNT_NOT_FOUND`. Then `acquire()` reserves it, so two renders cannot use one element.
3. **Load the script.** `ScriptLoader` in `loader.ts` adds
   `<script id="hc-loader-script" src="loaderUrl">`. This happens once per page.
4. **Call the loader.** `buildLoaderOptions()` in `client.ts` makes the final payload, and
   `mount()` calls `window.HelpCenter('render', payload)`.
5. **The iframe appears.** The loader builds its URL from the three ids, the filter tags and
   whether a `user` was given.
6. **You get an instance.** The loader returns nothing, so the SDK finds the new iframe and
   reads `instanceId` from its URL. `render()` resolves here, before the content is ready.
7. **Ready.** The embed sends `HC_EMBED_READY`. The SDK checks the sender's origin, window and
   id, then emits `ready`. If nothing arrives in 15 seconds it emits `timeout`.
8. **Credentials.** The loader calls your `token` and `refreshToken` functions now, not
   earlier. A function that takes longer than 10 seconds fails with `CREDENTIAL_TIMEOUT`.
9. **Payload delivered.** The loader sends everything to the embed in `HC_SET_CONTEXT`.

**When the token expires:** the embed sends `HC_TOKEN_REFRESH_REQUEST`, the loader calls your
`onRefreshToken`, and the new token goes back in `HC_TOKEN_REFRESH_RESPONSE`.

**When you call `instance.destroy()`:** the iframe is removed, `destroyed` is emitted, and all
handlers are cleared.

## 4. The payload

### Fields

| Field              | Required | Type                | Chained method                                          | How it reaches the embed                                           |
| ------------------ | -------- | ------------------- | ------------------------------------------------------- | ------------------------------------------------------------------ |
| `tenantSlug`       | yes      | string              | `getHelpCenter(…)`, 1st                                 | iframe URL                                                         |
| `portalId`         | yes      | string              | `getHelpCenter(…)`, 2nd                                 | iframe URL                                                         |
| `treeId`           | yes      | string              | `getHelpCenter(…)`, 3rd                                 | iframe URL                                                         |
| `mount`            | yes      | selector or element | `render(mount)`                                         | Not sent. It is where the iframe goes.                             |
| `filterTags`       | no       | string array        | `withFilterTags('a', 'b')`                              | iframe URL and `HC_SET_CONTEXT`                                    |
| `categoryTags`     | no       | string array        | `withTicketTags('a', 'b')`                              | `HC_SET_CONTEXT`                                                   |
| `user`             | no       | object              | `withUser({…})`                                         | `HC_SET_CONTEXT`. Also sets `visibility=authenticated` in the URL. |
| `formInitializers` | no       | object              | `withFormInitializers({…})`                             | `HC_SET_CONTEXT`                                                   |
| `token`            | no       | string or function  | `withToken('…')`, `withTokenAsync(fn)`                  | `HC_SET_CONTEXT`                                                   |
| `refreshToken`     | no       | string or function  | `withRefreshToken('…')`, `withRefreshTokenAsync(fn)`    | `HC_SET_CONTEXT`                                                   |
| `onRefreshToken`   | no       | function            | `withOnRefreshToken(fn)`, `withOnRefreshTokenAsync(fn)` | `HC_TOKEN_REFRESH_RESPONSE`, on request                            |

Three more options control the SDK only and are never sent: `readyTimeoutMs`,
`credentialTimeoutMs` and `onExisting`.

### The same payload at each stage

These values were captured in Chromium against the mock CRM.

**Stage 1. What you write**

```js
const actimo = initActimo360({ loaderUrl: 'http://localhost:4174/sdk/loader.js' });

const instance = await actimo
  .getHelpCenter('acme', 'support', 'refresh')
  .withFilterTags('billing', 'enterprise')
  .withTicketTags('vip')
  .withUser({ id: 'demo-user' })
  .withFormInitializers({ orderId: 'A-1' })
  .withToken('access-1')
  .withRefreshToken('refresh-1')
  .withOnRefreshToken(() => 'access-2')
  .render('#help');
```

**Stage 2. What the SDK gives the loader**

The mount is now an element, and every credential is a function. The loader ignores a plain
string `token`, so the SDK wraps it.

```
window.HelpCenter('render', {
  tenantSlug: 'acme',
  portalId: 'support',
  treeId: 'refresh',
  mount: <div id="help">,
  filterTags: ['billing', 'enterprise'],
  categoryTags: ['vip'],
  user: { id: 'demo-user' },
  formInitializers: { orderId: 'A-1' },
  token: [function],
  refreshToken: [function],
  onRefreshToken: [function]
})
```

**Stage 3. The iframe URL the loader builds**

```
http://localhost:4174/embed/acme/support/refresh
  ?instanceId=hc_inst_1798365050992_1
  &tags%5B%5D=billing
  &tags%5B%5D=enterprise
  &visibility=authenticated
```

The token is not in the URL. `%5B%5D` is `[]`.

**Stage 4. What the embed receives when it is ready**

```json
{
  "type": "HC_SET_CONTEXT",
  "instanceId": "hc_inst_1798365050992_1",
  "payload": {
    "token": "access-1",
    "refreshToken": "refresh-1",
    "user": { "id": "demo-user" },
    "filterTags": ["billing", "enterprise"],
    "categoryTags": ["vip"],
    "formInitializers": { "orderId": "A-1" },
    "loader": { "problems": [], "tokenProvided": "function" }
  }
}
```

The loader adds the `loader` part for diagnostics. The real loader puts more in it than the mock.

**Stage 5. What the embed receives after asking for a new token**

```json
{
  "type": "HC_TOKEN_REFRESH_RESPONSE",
  "instanceId": "hc_inst_1798365050992_1",
  "payload": { "token": "access-2" }
}
```

### See the payload yourself

- `instance.options` shows the options that were used. String credentials never appear as text.
- `instance.iframe.src` shows the URL from stage 3.
- `instance.on('credential-resolved', console.log)` shows that a token was given
  (`hasValue: true`), never the token.
- `createHelpCenter({ loaderUrl, debug: true })` prints each step to the console.

## 5. Ways to pass the payload

All three end in the same `client.render()`, so the result is the same.

**A. One options object**

```ts
const helpCenter = createHelpCenter({ loaderUrl });

const instance = await helpCenter.render({
  tenantSlug: 'acme',
  portalId: 'support',
  treeId: 'faq',
  mount: '#help',
  filterTags: ['billing'],
  user: { id: 'demo-user' },
  token: () => auth.getAccessToken()
});
```

**B. The chained style**

```ts
const instance = await initActimo360({ loaderUrl })
  .getHelpCenter('acme', 'support', 'faq')
  .withFilterTags('billing')
  .withUser({ id: 'demo-user' })
  .withTokenAsync(() => auth.getAccessToken())
  .render('#help');
```

**C. A portal, for several trees that share values**

```ts
const portal = helpCenter.portal({
  tenantSlug: 'acme',
  portalId: 'support',
  user: { id: 'demo-user' },
  token: () => auth.getAccessToken()
});

await portal.render({ treeId: 'faq', mount: '#faq' });
await portal.render({ treeId: 'guides', mount: '#guides', filterTags: ['billing'] });
```

After any of them:

```ts
await instance.waitForReady();
instance.on('credential-error', ({ step, error }) => report(step, error));
instance.destroy();
```

## 6. How the tests pass the payload

There are two kinds of test. Both call the same public functions you would.

|                            | Unit tests (`tests/`)                                     | Browser tests (`e2e/`)                     |
| -------------------------- | --------------------------------------------------------- | ------------------------------------------ |
| SDK code used              | `src/` directly                                           | `dist/`, the built package                 |
| Loader                     | `installFakeLoader()`                                     | `mock-loader.js` from the mock CRM         |
| Loader URL                 | `https://crm.example.test/sdk/loader.js`, never requested | `http://localhost:4174/sdk/loader.js`      |
| Where you read the payload | `fake.calls`                                              | The iframe URL and the embed's `#log` text |
| Command                    | `npm test`                                                | `npm run test:e2e`                         |

### Unit test

The fake loader records every call in `fake.calls`. One entry looks like
`['render', { tenantSlug: 'acme', … }]`, which is stage 2 above.

```ts
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest';
import { initActimo360 } from '../src/client.js';
import type { HelpCenterClient } from '../src/types.js';
import {
  LOADER_URL,
  installFakeLoader,
  makeMount,
  resetDom,
  type FakeLoader
} from './helpers/fake-loader.js';

let fake: FakeLoader;
let client: HelpCenterClient;

beforeEach(() => {
  resetDom();
  fake = installFakeLoader(); // pretends to be the CRM's loader.js
  client = initActimo360({ loaderUrl: LOADER_URL }); // package configuration
});
afterEach(() => {
  client.destroyAll();
  fake.uninstall();
});

it('passes my payload to the loader', async () => {
  makeMount('help'); // adds <div id="help">

  // 1. Pass the payload.
  await client
    .getHelpCenter('acme', 'support', 'faq')
    .withFilterTags('billing')
    .withUser({ id: 7 })
    .withToken('access-1')
    .render('#help');

  // 2. Read what the loader received.
  const [method, payload] = fake.calls[0] as [string, Record<string, unknown>];
  expect(method).toBe('render');
  expect(payload).toMatchObject({
    tenantSlug: 'acme',
    portalId: 'support',
    treeId: 'faq',
    filterTags: ['billing'],
    user: { id: 7 }
  });

  // 3. Credentials arrive as functions, so call them to see the value.
  await expect((payload.token as () => Promise<unknown>)()).resolves.toBe('access-1');
});
```

Save it as `tests/my-payload.test.ts` and run only that file:

```sh
npx vitest run tests/my-payload.test.ts
```

Useful helpers in [fake-loader.ts](../tests/helpers/fake-loader.ts):

| Helper                                                                                | Use                                          |
| ------------------------------------------------------------------------------------- | -------------------------------------------- |
| `makeMount('help')`                                                                   | Adds an element to render into.              |
| `postFromEmbed(instance.iframe, { type: 'HC_EMBED_READY', instanceId: instance.id })` | Pretends the Help Center is ready.           |
| `installFakeLoader({ failFirst: 1 })`                                                 | The first script load fails, to test retry.  |
| `installFakeLoader({ hang: true })`                                                   | The script never loads, to test the timeout. |

### Browser test

Here the payload crosses a real iframe between two origins. The test runs the SDK inside the
page, then reads what the embed printed. This is a short form of the chained test in
[sdk.spec.ts](../e2e/sdk.spec.ts):

```ts
// 1. Pass the payload inside the browser page.
const id = await page.evaluate(async (loaderUrl) => {
  const instance = await window.sdk
    .initActimo360({ loaderUrl })
    .getHelpCenter('acme', 'support', 'refresh')
    .withFilterTags('a')
    .withUser({ id: 7 })
    .withTokenAsync(async () => 'access-1')
    .withOnRefreshTokenAsync(async () => 'access-2')
    .render('#help');
  return instance.id;
}, LOADER_URL);

// 2. Check the iframe URL (stage 3).
await expect(page.locator('#help iframe')).toHaveAttribute('src', /visibility=authenticated/);

// 3. Check what the embed received (stage 4).
await expect(embedFrame(page, id).locator('#log')).toContainText('"token":"access-1"');
```

The mock embed changes its behaviour with the tree id:

| `treeId`      | What happens                                           |
| ------------- | ------------------------------------------------------ |
| `silent`      | Never becomes ready. Use it to test `timeout`.         |
| `refresh`     | Asks for a new token. Use it to test `onRefreshToken`. |
| anything else | Becomes ready normally.                                |

These names mean something only to the mock. A real CRM needs real ids.

### Which test to copy

| To test                           | Look at                                                             |
| --------------------------------- | ------------------------------------------------------------------- |
| An options object                 | `client.test.ts`, "loads the script, calls the loader with a copy…" |
| The chained style                 | `builder.test.ts`, "passes everything to the loader…"               |
| Shared values across trees        | `portal.test.ts`, "fixes tenantSlug and portalId…"                  |
| The payload arriving in the embed | `sdk.spec.ts`, "sends the host token, user and tags to the embed…"  |
| Token renewal                     | `sdk.spec.ts`, "answers the embed token refresh request…"           |
| A specific error                  | `error-codes.test.ts`, the test named after the code                |

## 7. Run it locally

```sh
npm install
npm run build
node e2e/server.mjs
```

Open <http://localhost:4173/examples/fluent/index.html>. You should see "Status: ready" and the
stage 4 payload as text. Change the values in
[examples/fluent/index.html](../examples/fluent/index.html) and refresh.

For the real production Help Center, use port 8765, which that CRM allows:

```sh
HOST_PORT=8765 CRM_PORT=4177 node e2e/server.mjs
```

Then open <http://localhost:8765/examples/playground/index.html>. From a port the CRM does not
allow, the iframe stays blank and you get `READY_TIMEOUT`.

| Command             | What it does                                                             |
| ------------------- | ------------------------------------------------------------------------ |
| `npm test`          | Unit tests                                                               |
| `npm run test:e2e`  | Builds, then runs the browser tests                                      |
| `npm run check`     | Types, lint, formatting, unit tests, build and package checks            |
| `npm run build`     | Creates `dist/`. Run it after changing `src/` and before opening a page. |
| `npm run changeset` | Records a change for the next release                                    |

## 8. Where to make a change

| To change                | Edit                                                                          |
| ------------------------ | ----------------------------------------------------------------------------- |
| Add a payload field      | `types.ts`, `options.ts`, `buildLoaderOptions()` in `client.ts`, `builder.ts` |
| Add a chained method     | `HelpCenterBuilder` in `types.ts`, then `builder.ts`                          |
| Change a default timeout | `constants.ts`                                                                |
| Add an error code        | `errors.ts`, plus a scenario in `error-codes.test.ts`                         |
| Add an event             | `InstanceEvents` in `types.ts`, then emit it in `instance.ts`                 |
| Change script loading    | `loader.ts`                                                                   |

Every change to the public API also needs a test, a README update and a changeset. The SDK can
only pass on fields the CRM's loader supports, so check [RESEARCH.md](RESEARCH.md) first.
