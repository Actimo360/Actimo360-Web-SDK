# @actimo360/web-sdk

Typed SDK for embedding the Actimo360 Help Center in any web page. It loads the CRM's embed
loader for you, validates options, and turns the loader's silent failures into typed errors
and events.

- Zero runtime dependencies. ESM and CommonJS builds with full TypeScript types.
- Safe to import in server-rendered code. Nothing touches the DOM until `render()`.
- Loads the loader script once per page, retries failed loads, cleans up on `destroy()`.
- Never logs credential values.

Contents: [Install](#install) · [Quick start](#quick-start) · [Options](#options) ·
[Fluent style](#fluent-style) ·
[Several trees of one portal](#several-trees-of-one-portal) · [API](#api) · [Events](#events) ·
[Errors](#errors) · [Authentication](#authentication) ·
[Content Security Policy](#content-security-policy) · [Frameworks](#frameworks) ·
[Troubleshooting](#troubleshooting) · [Browser support](#browser-support) ·
[Examples](#examples) · [Development](#development)

## Install

```sh
npm install @actimo360/web-sdk
```

You also need the URL of your CRM's loader script. Get it from your Actimo360 administrator
and keep it in configuration, for example an environment variable. The SDK never hardcodes it.

## Quick start

```ts
import { createHelpCenter } from '@actimo360/web-sdk';

const helpCenter = createHelpCenter({
  loaderUrl: 'https://crm.example.com/sdk/loader.js'
});

const instance = await helpCenter.render({
  tenantSlug: 'acme',
  portalId: 'support',
  treeId: 'getting-started',
  mount: '#help-center'
});

await instance.waitForReady();
```

```html
<!-- The iframe fills its container, so give the container a height. -->
<div id="help-center" style="height: 600px"></div>
```

## Options

### `createHelpCenter(config)`

| Option                         | Type                   | Default | Description                                                                                   |
| ------------------------------ | ---------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `loaderUrl`                    | `string`               | none    | Absolute `http(s)` URL of the loader. Its origin becomes the CRM origin. Required.            |
| `loader.timeoutMs`             | `number`               | `10000` | Give up on a script load attempt after this long.                                             |
| `loader.retries`               | `number`               | `2`     | Extra attempts after a failed or timed-out load.                                              |
| `loader.retryDelayMs`          | `number`               | `500`   | Delay before the first retry. Doubles each attempt.                                           |
| `loader.nonce`                 | `string`               | none    | CSP nonce written to the injected `<script>` tag.                                             |
| `defaults.readyTimeoutMs`      | `number`               | `15000` | Default `readyTimeoutMs` for every `render()`.                                                |
| `defaults.credentialTimeoutMs` | `number`               | `10000` | Default `credentialTimeoutMs` for every `render()`.                                           |
| `defaults.onExisting`          | `'throw' \| 'replace'` | `throw` | Default `onExisting` for every `render()`.                                                    |
| `debug`                        | `boolean`              | `false` | Log lifecycle lines with `console.debug`, prefixed `[Actimo360]`. Never includes credentials. |

### `render(options)`

| Option                | Type                      | Required | Description                                                                                     |
| --------------------- | ------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| `tenantSlug`          | `string`                  | yes      | Tenant identifier. Becomes a path segment of the embed URL.                                     |
| `portalId`            | `string`                  | yes      | Portal identifier.                                                                              |
| `treeId`              | `string`                  | yes      | Tree (content root) to show.                                                                    |
| `mount`               | `string \| Element`       | yes      | CSS selector or element. The SDK resolves selectors and passes the element to the loader.       |
| `filterTags`          | `string[]`                | no       | Sent as `tags[]` query parameters and in the context handshake.                                 |
| `categoryTags`        | `string[]`                | no       | Sent in the context handshake only.                                                             |
| `user`                | `object`                  | no       | Presence switches the embed to the authenticated view. Sent in the context handshake.           |
| `formInitializers`    | `Record<string, unknown>` | no       | Prefill values for embedded forms. Sent in the context handshake.                               |
| `token`               | `string \| () => string`  | no       | Access token, or a sync or async function returning one. See [Authentication](#authentication). |
| `refreshToken`        | `string \| () => string`  | no       | Refresh token value handed to the embed alongside the access token.                             |
| `onRefreshToken`      | `() => string`            | no       | Called when the embed asks for a new access token. May be async.                                |
| `readyTimeoutMs`      | `number`                  | no       | Emit `timeout` if no ready signal arrives in time. Default `15000`.                             |
| `credentialTimeoutMs` | `number`                  | no       | Reject a credential function that has not settled in time. Default `10000`.                     |
| `onExisting`          | `'throw' \| 'replace'`    | no       | What to do if this client already has an instance in the container. Default `'throw'`.          |

Every option is validated before the loader is called. A wrong type or an empty required
string rejects with `INVALID_OPTIONS` naming the option. Arrays and objects are copied, so
changing your own object after `render()` has no effect.

## Fluent style

The same render, written as a chain. Use whichever style you prefer; both produce the same
`HelpCenterInstance`.

```ts
import { initActimo360 } from '@actimo360/web-sdk';

const actimo = initActimo360({ loaderUrl: 'https://crm.example.com/sdk/loader.js' });

const instance = await actimo
  .getHelpCenter('acme', 'support', 'getting-started')
  .withFilterTags('billing', 'enterprise')
  .withTicketTags('vip', 'web-portal')
  .withUser({ id: session.userId })
  .withTokenAsync(() => auth.getAccessToken())
  .withOnRefreshTokenAsync(() => auth.renewAccessToken())
  .render('#help-center');
```

| Call                                          | `render()` option  | Called more than once |
| --------------------------------------------- | ------------------ | --------------------- |
| `getHelpCenter(tenantSlug, portalId, treeId)` | the three ids      | new builder each time |
| `withFilterTags(...tags)`                     | `filterTags`       | adds tags             |
| `withTicketTags(...tags)`                     | `categoryTags`     | adds tags             |
| `withUser(user)`                              | `user`             | last wins             |
| `withFormInitializers(values)`                | `formInitializers` | last wins             |
| `withToken(string)`                           | `token`            | last wins             |
| `withTokenAsync(fn)`                          | `token`            | last wins             |
| `withRefreshToken(string)`                    | `refreshToken`     | last wins             |
| `withRefreshTokenAsync(fn)`                   | `refreshToken`     | last wins             |
| `withOnRefreshToken(fn)`                      | `onRefreshToken`   | last wins             |
| `withOnRefreshTokenAsync(fn)`                 | `onRefreshToken`   | last wins             |
| `render(mount, options?)`                     | `mount`            | renders again         |

- `initActimo360(config)` returns the same client as `createHelpCenter(config)` and takes the
  same options, so `actimo.portal()`, `actimo.instances` and `actimo.destroyAll()` work too.
- `render()` takes `readyTimeoutMs`, `credentialTimeoutMs` and `onExisting` as a second
  argument, for example `.render('#help-center', { onExisting: 'replace' })`.
- Each `with…()` changes the builder and returns it, so optional steps work without
  reassigning: `if (user) builder.withUser(user)`.
- A wrong argument throws `INVALID_OPTIONS` at that call. `render()` itself always returns a
  promise and rejects like `client.render()`.
- `withToken()` sends the same value again after a reload. Use `withTokenAsync()` for tokens
  that expire.

## Several trees of one portal

A portal usually has more than one tree, and a page may show several of them at once. Every
`render()` is its own loader instance: its own iframe, instance id, ready timer, events and
credential calls. What happens in one tree never changes another. `client.portal()` binds the
tenant and portal once so each tree only names itself and its container.

```ts
const support = helpCenter.portal({
  tenantSlug: 'acme',
  portalId: 'support',
  // Shared by every tree of this portal. Any tree may override a value.
  user: { id: session.userId },
  token: () => auth.getAccessToken(),
  readyTimeoutMs: 20000
});

const [faq, guides] = await Promise.all([
  support.render({ treeId: 'faq', mount: '#faq' }),
  support.render({ treeId: 'guides', mount: '#guides', filterTags: ['enterprise'] })
]);

faq.on('ready', () => analytics.track('faq_ready')); // fires for faq only
await guides.waitForReady(); // waits for guides only

support.getInstance('faq')?.reload(); // act on one tree without keeping your own map
support.destroyAll(); // tears down this portal's trees, nothing else
```

Rules:

- `tenantSlug` and `portalId` are fixed for the portal. A tree that passes a different value
  rejects with `INVALID_OPTIONS`; create another portal instead.
- Portal values are defaults. A tree's own option replaces the portal's for that key; arrays
  and objects are replaced, not merged. Values are copied at `portal()` time.
- A shared credential function is called once per tree, each time that tree reports ready,
  and each call is timed and reported on the tree that made it.
- `portal.instances` lists every live instance of that tenant and portal, including ones
  rendered with `client.render()` directly. `client.instances` and `client.destroyAll()` keep
  covering everything.
- Each tree needs its own container. Two trees in one container are still `ALREADY_MOUNTED`.
- `client.portal()` is safe at module scope and on the server. It validates and copies the
  options and touches nothing else.

To find instances without a portal handle, use `client.getInstances({ treeId })`, which also
accepts `tenantSlug`, `portalId` and `container`.

## API

### `createHelpCenter(config): HelpCenterClient`

Creates a client bound to one loader URL. Safe to call at module scope and on the server. It
stores the configuration and does nothing else until `load()` or `render()`.

### `HelpCenterClient`

| Member                                         | Description                                                                                                                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `load(): Promise<void>`                        | Injects the loader script, or attaches to one already on the page. Concurrent calls share one promise. After a failure the next call starts over. `render()` calls this for you. |
| `render(options): Promise<HelpCenterInstance>` | Validates options, loads the loader if needed, renders one tree. Resolves once the iframe is in the DOM, before the embed is ready.                                              |
| `instances`                                    | Read-only array of live instances created by this client, oldest first.                                                                                                          |
| `getInstances(filter?)`                        | Live instances matching every given field of `{ tenantSlug?, portalId?, treeId?, container? }`. No filter returns them all.                                                      |
| `portal(options): HelpCenterPortal`            | A handle bound to one tenant and portal with shared defaults for its trees. See [Several trees of one portal](#several-trees-of-one-portal).                                     |
| `getHelpCenter(tenantSlug, portalId, treeId)`  | Starts a chain for one tree. See [Fluent style](#fluent-style).                                                                                                                  |
| `state`                                        | `'idle' \| 'loading' \| 'loaded' \| 'failed'`.                                                                                                                                   |
| `destroyAll(): void`                           | Destroys every live instance and cancels renders still waiting for the loader or for a container.                                                                                |

### `HelpCenterInstance`

| Member                             | Description                                                                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                               | The loader's instance id.                                                                                                               |
| `iframe`                           | The `<iframe>` element the loader appended.                                                                                             |
| `container`                        | The resolved mount element.                                                                                                             |
| `options`                          | Frozen copy of the render options.                                                                                                      |
| `state`                            | `'mounted' \| 'ready' \| 'timed-out' \| 'destroyed'`.                                                                                   |
| `on(event, handler): () => void`   | Subscribe. Returns an unsubscribe function.                                                                                             |
| `once(event, handler): () => void` | Subscribe for one call.                                                                                                                 |
| `waitForReady({ timeoutMs? })`     | Resolves with `{ readyAfterMs }` on ready. Rejects with `READY_TIMEOUT` or `INSTANCE_DESTROYED`. Resolves immediately if already ready. |
| `reload(): Promise<void>`          | Reloads the iframe in place and re-arms the ready timer. Resolves once the reload is issued; chain `waitForReady()`.                    |
| `destroy(): void`                  | Removes the iframe through the loader, clears timers and handlers, emits `destroyed`. Idempotent.                                       |

### `HelpCenterPortal`

Returned by `client.portal({ tenantSlug, portalId, ...sharedDefaults })`. The shared defaults
accept every `render()` option except `treeId` and `mount`.

| Member                   | Description                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `tenantSlug`, `portalId` | The ids this portal is bound to.                                                                                            |
| `instances`              | Live instances of this tenant and portal, however they were rendered, oldest first.                                         |
| `render(options)`        | Renders one tree. `options` is `treeId`, `mount` and any override of the shared defaults. Same errors as `client.render()`. |
| `getInstances(treeId)`   | Live instances of one tree of this portal.                                                                                  |
| `getInstance(treeId)`    | The oldest live instance of one tree, or `undefined`.                                                                       |
| `destroyAll(): void`     | Destroys this portal's live instances (reason `destroyAll`) and cancels its pending renders. Other portals are untouched.   |

### Helpers

| Export                             | Description                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `initActimo360(config)`            | Same as `createHelpCenter(config)`, named for the [fluent style](#fluent-style). |
| `isHelpCenterSupported(): boolean` | `true` only in a browser with a DOM and `postMessage`. Never throws.             |
| `isHelpCenterError(value, code?)`  | Type guard, optionally narrowed to one code.                                     |
| `HelpCenterError`                  | The error class. See [Errors](#errors).                                          |

### Lifecycle

```
render()  ──▶ mounted ──HC_EMBED_READY──▶ ready
                 │
                 └──readyTimeoutMs──▶ timed-out ──HC_EMBED_READY──▶ ready
destroy() from any state ──▶ destroyed
```

A late ready signal after a timeout still moves the instance to `ready`. Nothing is torn down
automatically.

## Events

Subscribe with `instance.on(event, handler)`. Handlers run synchronously in subscription order.
A handler that throws never affects the loader or other handlers; the error is reported with
`console.error` so it is not lost.

| Event                 | Payload                                              | When                                                                             |
| --------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| `ready`               | `{ readyAfterMs }`                                   | The embed reported ready. Also after a `reload()`.                               |
| `timeout`             | `{ waitedMs }`                                       | No ready signal within `readyTimeoutMs`.                                         |
| `refresh-requested`   | `{}`                                                 | The embed asked the host for a new access token.                                 |
| `credential-resolved` | `{ step, durationMs, hasValue }`                     | A `token`, `refreshToken` or `onRefreshToken` call returned.                     |
| `credential-error`    | `{ step, error, timedOut }`                          | A credential call threw or timed out.                                            |
| `message`             | `{ type, data }`                                     | Any message from this instance's iframe, including types added by the CRM later. |
| `destroyed`           | `{ reason: 'destroy' \| 'replace' \| 'destroyAll' }` | The instance was torn down.                                                      |

```ts
const off = instance.on('timeout', ({ waitedMs }) => {
  analytics.track('help_center_slow', { waitedMs });
});
off(); // unsubscribe
```

## Errors

Every failure is a `HelpCenterError` with a stable `code`, a message, an optional `hint` with
the next step, and `cause` when another error triggered it. Check `code`, not the message.

```ts
import { HelpCenterError, isHelpCenterError } from '@actimo360/web-sdk';

try {
  const instance = await helpCenter.render(options);
  await instance.waitForReady();
} catch (err) {
  if (isHelpCenterError(err, 'READY_TIMEOUT')) showFallbackLink();
  else if (err instanceof HelpCenterError) console.error(err.code, err.message, err.hint);
  else throw err;
}
```

| Code                  | Raised by                  | Meaning                                                                                                           |
| --------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `SSR_UNAVAILABLE`     | `load`, `render`           | No `window` or `document`. Call from client-side code.                                                            |
| `INVALID_CONFIG`      | `createHelpCenter`, `load` | `loaderUrl` missing, relative, or not `http(s)`.                                                                  |
| `INVALID_OPTIONS`     | `render`                   | A render option has the wrong type or is empty. The message names it.                                             |
| `MOUNT_NOT_FOUND`     | `render`                   | The mount selector matched nothing.                                                                               |
| `ALREADY_MOUNTED`     | `render`                   | This client already has an instance in that container. Use `onExisting: 'replace'`.                               |
| `LOADER_LOAD_FAILED`  | `load`, `render`           | The script tag fired `error` on every attempt. Usually a wrong URL or a CSP block.                                |
| `LOADER_TIMEOUT`      | `load`, `render`           | The script never fired `load` within `loader.timeoutMs` on any attempt.                                           |
| `LOADER_CONFLICT`     | `load`, `render`           | A loader tag from a different origin is already on the page.                                                      |
| `LOADER_INCOMPATIBLE` | `load`, `render`           | The script ran but did not install the loader, or the loader did not tag the iframe as expected.                  |
| `RENDER_FAILED`       | `render`                   | The loader threw or appended no iframe. The loader logs its reason to the console.                                |
| `READY_TIMEOUT`       | `waitForReady`             | No ready signal in time. `render()` itself never rejects with this.                                               |
| `INSTANCE_DESTROYED`  | `waitForReady`, `reload`   | The instance was destroyed first.                                                                                 |
| `CREDENTIAL_TIMEOUT`  | credential calls           | A credential function did not settle within `credentialTimeoutMs`. Surfaces through the `credential-error` event. |

`createHelpCenter()` throws synchronously only when `loaderUrl` is not a non-empty string.
URL parsing happens in `load()`, so module-scope calls stay side-effect free on the server.

## Authentication

Public content needs no credentials. For signed-in users pass `user` and the credential
options. The SDK forwards them to the loader, which sends them to the embed inside the
iframe over `postMessage` restricted to the CRM origin.

```ts
const instance = await helpCenter.render({
  tenantSlug: 'acme',
  portalId: 'support',
  treeId: 'billing',
  mount: '#help-center',
  user: { id: session.userId, email: session.email },
  token: () => auth.getAccessToken(),
  refreshToken: () => auth.getRefreshToken(),
  onRefreshToken: () => auth.renewAccessToken()
});
```

How the three credential options differ:

- **`token`** is the access token. It is requested every time the embed reports ready,
  including after `reload()`. A string is accepted and wrapped in a function for you.
- **`refreshToken`** is a second credential value handed to the embed with the access token,
  for embeds that renew on their own.
- **`onRefreshToken`** is a callback the embed triggers when its access token is rejected. Return
  a new access token. If it throws, the embed is told the renewal was rejected. If you do not
  pass it, the embed is told no handler exists.

Rules the SDK enforces:

- Each credential call is given `credentialTimeoutMs`. A hung function is rejected with
  `CREDENTIAL_TIMEOUT` so the handshake never stalls silently.
- A credential function that throws does not break the embed. The loader records the problem
  and proceeds without that value; you get a `credential-error` event.
- `onRefreshToken` may be called more than once concurrently if the embed sends several
  requests. Memoise an in-flight renewal in your own code if that matters.
- Credential values never appear in SDK logs, events, or error messages. The `credential-error`
  event carries your own thrown error unchanged, so keep secrets out of error messages too.
- Passing `user` without a `token` requests the authenticated view with no credential. What the
  embed does then is up to the CRM.
- `onRefreshToken` should return a string. A resolved `null` or `undefined` is forwarded to the
  embed as a successful response with no token; throw instead if renewal is impossible.

## Content Security Policy

The host page needs these directives, each allowing the CRM origin (the origin of `loaderUrl`):

| Directive    | Why                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------- |
| `script-src` | The loader script. Pass `loader.nonce` if you use nonces.                                   |
| `frame-src`  | The embed iframe.                                                                           |
| `img-src`    | The loader's diagnostic beacons. Blocking them is harmless but hides problems from the CRM. |

Not needed: `connect-src` (nothing uses `fetch`), `style-src` changes (styles are set through
the CSSOM, which CSP does not restrict), `unsafe-eval`, and any CORS headers.

The CRM side must allow your origin in `frame-ancestors`. If it does not, the iframe stays
blank and you see `READY_TIMEOUT`. Ask your Actimo360 administrator to add the origin.

## Frameworks

### React

```tsx
import { useEffect, useRef } from 'react';
import type { HelpCenterInstance } from '@actimo360/web-sdk';
import { helpCenter } from './help-center'; // createHelpCenter({ loaderUrl })

export function HelpCenter({ treeId }: { treeId: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    let instance: HelpCenterInstance | undefined;
    let cancelled = false;
    helpCenter
      .render({ tenantSlug: 'acme', portalId: 'support', treeId, mount: ref.current })
      .then((i) => {
        if (cancelled) i.destroy();
        else instance = i;
      })
      .catch(console.error);
    return () => {
      cancelled = true;
      instance?.destroy();
    };
  }, [treeId]);

  return <div ref={ref} style={{ height: 600 }} />;
}
```

A full example with a reusable hook lives in [examples/react](examples/react).

### Next.js and other SSR frameworks

Create the client in a shared module. It is safe to import from server components, because
nothing runs until `render()`. Render only in a client component's effect.

```ts
// lib/help-center.ts
import { createHelpCenter } from '@actimo360/web-sdk';
export const helpCenter = createHelpCenter({
  loaderUrl: process.env.NEXT_PUBLIC_HELP_CENTER_LOADER_URL!
});
```

`isHelpCenterSupported()` returns `false` on the server and `load()` or `render()` reject with
`SSR_UNAVAILABLE`, so a mistake is loud rather than a crash.

### Plain HTML

```html
<div id="help-center" style="height: 600px"></div>
<script type="module">
  import { createHelpCenter } from 'https://cdn.example.com/@actimo360/web-sdk/dist/index.js';
  const helpCenter = createHelpCenter({ loaderUrl: 'https://crm.example.com/sdk/loader.js' });
  helpCenter.render({
    tenantSlug: 'acme',
    portalId: 'support',
    treeId: 'faq',
    mount: '#help-center'
  });
</script>
```

See [examples/plain-html](examples/plain-html).

### Pages that already include the loader snippet

If the page already has `<script id="hc-loader-script" src="...">`, the SDK attaches to that tag
instead of injecting another, as long as its origin matches `loaderUrl`. A different origin
rejects with `LOADER_CONFLICT`. Only one loader can exist per page.

## Troubleshooting

**Only the Help Center header shows; the iframe is 150 px tall.**
The loader gives the iframe `height: 100%`, and a percentage height only resolves against a
parent with a definite height. `min-height`, `flex: 1` inside a `min-height` container, or
`height: auto` all make the browser fall back to the iframe default of 150 px, which clips the
content below the header. Give the mount element a real height (`height: 600px`,
`height: 70vh`, or `flex: 1` inside a container with `height: 100vh`).

**The iframe is there but empty, then `timeout` fires.**
The CRM probably does not allow your origin in `frame-ancestors`. Check the browser console for
a frame-blocking message.

**`READY_TIMEOUT` on a slow network, but it works later.**
`readyTimeoutMs` is 15 seconds by default. The instance keeps listening: a late ready still
fires `ready`. Raise the timeout, or call `reload()` and `waitForReady()` again.

**`LOADER_LOAD_FAILED` immediately.**
The script tag fired `error`. Verify `loaderUrl` in a browser tab, then check `script-src`.
The SDK retries with backoff before giving up and removes the failed tag, so fixing the config
and calling `render()` again works without a page reload.

**`LOADER_INCOMPATIBLE`.**
The script loaded but did not install `window.HelpCenter`, or it appended an iframe without an
instance id. The URL points at something other than the Help Center loader, or the CRM shipped
a loader this SDK version does not understand. Check the SDK changelog.

**`ALREADY_MOUNTED` after navigating in a single-page app.**
The previous instance was not destroyed. Destroy it in your unmount or cleanup path, or pass
`onExisting: 'replace'`. In React Strict Mode effects run twice; the example hook in
`examples/react` shows the cleanup pattern, and `destroyAll()` cancels a render that is still
waiting for the loader.

**The embed does not see my token.**
Subscribe to `credential-error`. A thrown or hung `token` function is reported there, and the
loader proceeds with `null`. Also confirm `user` is set when the content needs the authenticated
view.

**Two Help Centers appeared in one container.**
That container was rendered by something other than this client, for example a raw loader
snippet. The SDK only tracks its own instances. Remove the other integration.

**I need to change tags or the tree.**
The loader has no update command. Call `render()` again with `onExisting: 'replace'`.

**I show several trees and want to act on just one.**
Keep the instance `render()` returned, or look it up with `client.getInstances({ treeId })` or
`portal.getInstance(treeId)`. Every event, timer and credential call belongs to exactly one
instance, so acting on one tree never touches another.

Turn on `debug: true` to get a `[Actimo360]`-prefixed line for each lifecycle step.

## Browser support

The package targets ES2022 and uses `Error.cause`, `URL`, `Map` and `postMessage`. That means:

| Browser         | Minimum |
| --------------- | ------- |
| Chrome and Edge | 93      |
| Firefox         | 91      |
| Safari          | 15      |

Internet Explorer is not supported. The end-to-end suite runs in Chromium, Firefox and WebKit
through Playwright. Node 20 or newer is supported for server-side import.

## Examples

- [examples/plain-html](examples/plain-html): one HTML file, no build step, with ready and
  error handling and a destroy button.
- [examples/react](examples/react): Vite + React + TypeScript with a `useHelpCenter` hook, tree
  switching, signed-in mode and an event log.
- [examples/fluent](examples/fluent): the fluent style on one HTML page.
- [examples/multi-embed](examples/multi-embed): several embeds on one page, grouped by portal
  through `client.portal()`, each with its own state, events, reload and destroy. Works against
  the mock CRM or a real one.

They run against the repository's mock CRM so you can try them without credentials:

```sh
npm install && npm run build
node e2e/server.mjs
# open http://localhost:4173/examples/plain-html/index.html
```

## Versioning

Semantic versioning, managed with Changesets. Breaking changes to the public API or to the
loader contract are majors. New options or events are minors. See [CHANGELOG.md](CHANGELOG.md)
and the [upgrade guide](docs/UPGRADING.md).

## Development

```sh
npm install
npm run check              # typecheck, lint, format, unit tests, build, publint, attw, Node smoke
npx playwright install     # once: downloads Chromium, Firefox and WebKit
npm run test:e2e           # Playwright in Chromium, Firefox and WebKit against a mock loader
npm run test:integration   # packs the SDK and builds fresh Vite and Next.js apps with it
npm run changeset          # record a change for the next release
```

On Linux, WebKit also needs system libraries: `sudo npx playwright install-deps webkit`.

The end-to-end suite serves the host page and a mock CRM (loader, embed page, beacon endpoint)
from two different ports, so origin checks on both sides of the postMessage handshake are real.
The mock loader in `e2e/fixtures/mock-loader.js` reproduces only behaviour verified in
[docs/RESEARCH.md](docs/RESEARCH.md); it is not the CRM's loader.

New to the code? Start with the [project guide](docs/PROJECT_GUIDE.md): folders, how the SDK works, and
how the payload travels in real use and in the tests.

Design and research: [docs/DESIGN.md](docs/DESIGN.md), [docs/RESEARCH.md](docs/RESEARCH.md).

## License

GPL-3.0-only. See [LICENSE](LICENSE).
