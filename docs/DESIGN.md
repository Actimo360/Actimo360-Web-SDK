# Actimo360 Web SDK design

Status: approved and implemented (2026-12-23). Decisions taken for the open points in §12:
pre-validate locally, recover the instance id from the iframe `src`, keep `reload()`, wrap
string tokens, package name `@actimo360/web-sdk` with ESM and CJS output.
2026-12-24: added the portal handle and instance filter (§2, §10 "Several trees of one portal")
as an additive minor; no loader change was needed.
2026-12-24: added the fluent style (`initActimo360`, `HelpCenterBuilder`, §2), also additive.

This design is built only on the facts in [RESEARCH.md](RESEARCH.md). Where the SDK adds
behaviour on top of the loader it is labelled **SDK layer**. Where the loader makes something
impossible it is labelled **Not supported by loader** with the research question that would
unblock it. Where the design leans on an assumption from the research it is labelled
**Assumption** with the research section.

Package name: `@actimo360/web-sdk` (placeholder, to confirm).

---

## 1. Goals and non-goals

Goals

- One typed entry point that loads the loader, renders trees, reports readiness and failure,
  and destroys cleanly.
- Every loader option is reachable with a precise type.
- Safe to import in SSR frameworks. Nothing touches `window` or `document` at module scope.
- Zero runtime dependencies.
- Never change what the loader does. The SDK validates, observes and wraps; it does not
  replace the loader's logic.

Non-goals

- Rendering the Help Center without the loader. The SDK always drives the CRM's `loader.js`.
- Styling the iframe. The loader sets `!important` styles the SDK cannot override.
- Supporting two CRM origins on one page. The loader keys on one script id, so there is one
  loader, and one origin, per page.

---

## 2. Public API

```ts
import { createHelpCenter, HelpCenterError, isHelpCenterSupported } from '@actimo360/web-sdk';
```

### `createHelpCenter(config): HelpCenterClient`

Creates a client bound to one loader URL. Safe to call anywhere, including on the server
and at module scope: it stores config and does nothing else. All browser work is deferred
to `load()` and `render()`.

### `HelpCenterClient`

| Member                                         | Description                                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `load(): Promise<void>`                        | Injects the loader script, or attaches to one already on the page. Idempotent. Called by `render()` automatically. |
| `render(options): Promise<HelpCenterInstance>` | Loads the loader if needed, validates options, renders one tree, resolves once the iframe is in the DOM.           |
| `instances: readonly HelpCenterInstance[]`     | Live instances created through this client, oldest first.                                                          |
| `getInstances(filter?)`                        | **SDK layer.** Live instances matching `{ tenantSlug?, portalId?, treeId?, container? }`.                          |
| `portal(options): HelpCenterPortal`            | **SDK layer.** A handle bound to one tenant and portal with shared defaults for its trees. Safe at module scope.   |
| `state: ClientState`                           | `'idle'                                                                                                            | 'loading' | 'loaded' | 'failed'`. |
| `destroyAll(): void`                           | Destroys every live instance of this client.                                                                       |

### `HelpCenterInstance`

| Member                                    | Description                                                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `id: string`                              | The loader's instance id. **Assumption** (RESEARCH §6): recovered from the iframe `src`.                                                       |
| `iframe: HTMLIFrameElement`               | The element the loader appended.                                                                                                               |
| `container: Element`                      | The resolved mount element.                                                                                                                    |
| `options: Readonly<RenderOptions>`        | A frozen copy of what was passed to `render()`.                                                                                                |
| `state: InstanceState`                    | See lifecycle.                                                                                                                                 |
| `on(event, handler): () => void`          | Subscribe. Returns an unsubscribe function.                                                                                                    |
| `once(event, handler): () => void`        | Subscribe for one call.                                                                                                                        |
| `waitForReady(opts?): Promise<ReadyInfo>` | Resolves on `ready`, rejects with `READY_TIMEOUT` or `INSTANCE_DESTROYED`.                                                                     |
| `reload(): Promise<void>`                 | Reloads the iframe in place. **Assumption** (RESEARCH §5): the embed re-sends `HC_EMBED_READY` after a reload and the loader handles it again. |
| `destroy(): void`                         | Calls the loader's `destroy`, detaches listeners, emits `destroyed`. Idempotent.                                                               |

### `HelpCenterPortal` (SDK layer)

A stateless view over the client for one `tenantSlug` and `portalId`. It owns nothing: every
tree it renders is an ordinary client instance, so `client.instances` and `client.destroyAll()`
are unaffected, and `portal.instances` is derived by filtering the client's live list.

| Member                   | Description                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `tenantSlug`, `portalId` | Fixed at creation. Validated as non-empty strings synchronously, with no DOM access.                                                         |
| `instances`              | Live instances of this tenant and portal, however they were rendered.                                                                        |
| `render(options)`        | Merges the portal defaults under the tree options (tree wins key by key; arrays and objects replaced) and calls `client.render()`.           |
| `getInstances(treeId)`   | Live instances of one tree.                                                                                                                  |
| `getInstance(treeId)`    | The oldest live instance of one tree, or `undefined`.                                                                                        |
| `destroyAll()`           | Destroys this portal's instances with reason `destroyAll` and cancels its renders still waiting for the loader. Other portals are untouched. |

A tree that passes a different `tenantSlug` or `portalId` rejects with `INVALID_OPTIONS`. Shared
credential functions are wrapped once per tree (§7), so each call is timed and reported on the
tree that made it.

### `initActimo360(config)` and `HelpCenterBuilder` (SDK layer)

A fluent form of `render()`, following the owner's whiteboard sketch: every method returns the
builder and a final `render()` ends the chain.

- `initActimo360()` is `createHelpCenter()` under another name. It returns the same client.
- `client.getHelpCenter(tenantSlug, portalId, treeId)` returns a new builder. Its `with…()`
  methods fill in `RenderOptions`; `render(mount, options?)` passes them to `client.render()`.
  There is no second rendering path, so lifecycle, events and errors are identical.
- Names are camelCase versions of the sketch. `withTicketTags` sets the loader's `categoryTags`
  (RESEARCH Q10: attached to tickets). `withFormInitializers` is not in the sketch; it is there
  so every loader option is reachable from the chain.
- The builder is mutable. An immutable one would silently drop a token when a caller wrote
  `builder.withToken(t)` without using the result. Every `getHelpCenter()` call starts fresh.
- Tag methods accumulate; everything else is last-call-wins, including between a method and
  its `Async` pair, because both set one option.
- String credentials are stored as functions, so logging a builder shows no value.

### `isHelpCenterSupported(): boolean`

`true` only in a browser with `window`, `document` and `postMessage`. Never throws.

---

## 3. TypeScript types

```ts
// Values a credential function may return. null means "no credential".
export type MaybePromise<T> = T | Promise<T>;
export type CredentialProvider = () => MaybePromise<string | null | undefined>;

export interface HelpCenterConfig {
  /** Absolute URL of the CRM's loader.js. Its origin becomes the CRM origin. Required. */
  loaderUrl: string;
  loader?: {
    /** Reject load() if the script has not executed within this time. Default 10000. */
    timeoutMs?: number;
    /** Extra attempts after the first failure. Default 2. */
    retries?: number;
    /** Delay before the first retry; doubles each time. Default 500. */
    retryDelayMs?: number;
    /** CSP nonce written to the injected <script>. Default none. */
    nonce?: string;
  };
  /** Defaults applied to every render() of this client. */
  defaults?: Pick<RenderOptions, 'readyTimeoutMs' | 'credentialTimeoutMs' | 'onExisting'>;
  /** Emit console.debug lines prefixed [Actimo360]. Default false. */
  debug?: boolean;
}

export interface RenderOptions {
  // Required by the loader. Must be non-empty strings.
  tenantSlug: string;
  portalId: string;
  treeId: string;
  /** CSS selector or element. Resolved by the SDK; the element is passed to the loader. */
  mount: string | Element;

  // Passed to the loader as-is.
  filterTags?: readonly string[];
  categoryTags?: readonly string[]; // Shape unconfirmed, RESEARCH Q10
  user?: HelpCenterUser; // Shape unconfirmed, RESEARCH Q10
  formInitializers?: Record<string, unknown>; // Shape unconfirmed, RESEARCH Q10

  // Credentials. Strings are wrapped in functions because the loader ignores a string token.
  token?: string | CredentialProvider;
  refreshToken?: string | CredentialProvider;
  onRefreshToken?: CredentialProvider;

  // SDK layer.
  /** Emit `timeout` if no HC_EMBED_READY within this time. Default 15000 (matches loader). */
  readyTimeoutMs?: number;
  /** Reject a credential call that has not settled in this time. Default 10000. */
  credentialTimeoutMs?: number;
  /** What to do when this client already has a live instance in the same container. Default 'throw'. */
  onExisting?: 'throw' | 'replace';
}

/** Open until the backend confirms a shape (RESEARCH Q10). */
export type HelpCenterUser = Record<string, unknown>;

// SDK layer: several trees of one portal.
export type PortalOptions = Omit<RenderOptions, 'treeId' | 'mount'>;
export type TreeRenderOptions = Omit<RenderOptions, 'tenantSlug' | 'portalId'>;
export interface InstanceFilter {
  tenantSlug?: string;
  portalId?: string;
  treeId?: string;
  container?: Element;
}

export type ClientState = 'idle' | 'loading' | 'loaded' | 'failed';
export type InstanceState = 'mounted' | 'ready' | 'timed-out' | 'destroyed';

export interface ReadyInfo {
  /** Milliseconds between render() resolving and HC_EMBED_READY. */
  readyAfterMs: number;
}

export interface InstanceEvents {
  ready: ReadyInfo;
  timeout: { waitedMs: number };
  'refresh-requested': Record<string, never>;
  'credential-resolved': { step: CredentialStep; durationMs: number; hasValue: boolean };
  'credential-error': { step: CredentialStep; error: unknown; timedOut: boolean };
  message: { type: string; data: unknown };
  destroyed: { reason: 'destroy' | 'replace' | 'destroyAll' };
}
export type CredentialStep = 'token' | 'refreshToken' | 'onRefreshToken';

export type HelpCenterErrorCode =
  | 'SSR_UNAVAILABLE'
  | 'INVALID_CONFIG'
  | 'INVALID_OPTIONS'
  | 'MOUNT_NOT_FOUND'
  | 'ALREADY_MOUNTED'
  | 'LOADER_LOAD_FAILED'
  | 'LOADER_TIMEOUT'
  | 'LOADER_CONFLICT'
  | 'LOADER_INCOMPATIBLE'
  | 'RENDER_FAILED'
  | 'READY_TIMEOUT'
  | 'INSTANCE_DESTROYED'
  | 'CREDENTIAL_TIMEOUT';

export class HelpCenterError extends Error {
  readonly name: 'HelpCenterError';
  readonly code: HelpCenterErrorCode;
  readonly cause?: unknown;
  /** Human-readable next step, for example "Give the mount element an explicit height". */
  readonly hint?: string;
}
```

---

## 4. Loader loading (SDK layer)

Sequence of `client.load()`:

1. If not in a browser, reject `SSR_UNAVAILABLE`.
2. Validate `loaderUrl` is an absolute `http(s)` URL, else reject `INVALID_CONFIG`.
   Derive `crmOrigin = new URL(loaderUrl).origin`. This mirrors how the loader computes it.
3. Look for an existing `<script id="hc-loader-script">`.
   - Present with the same origin: attach to it. If the loader has already executed, resolve.
     Otherwise wait for its `load` event. **Assumption** (RESEARCH §1): "already executed" is
     detected as `typeof window.HelpCenter === 'function' && !Array.isArray(window.HelpCenter.q)`,
     because the loader replaces the stub with a function that has no `.q`.
   - Present with a different origin: reject `LOADER_CONFLICT`. The page can only have one.
4. Otherwise create `<script id="hc-loader-script" src={loaderUrl} async>` with the nonce if
   given, append to `document.head`, and wait for `load` or `error`.
5. On `load`, verify `window.HelpCenter` is a function. If not, reject `LOADER_INCOMPATIBLE`.
6. On `error`, or no `load` within `loader.timeoutMs`, remove the tag, wait
   `retryDelayMs * 2^attempt`, and retry up to `loader.retries` times. After the last failure
   reject `LOADER_LOAD_FAILED` or `LOADER_TIMEOUT` with the attempt count in the message.
   The client state becomes `failed`; a later `load()` or `render()` starts over.

The SDK does not use the `window.HelpCenter.q` pre-load queue. It waits for the script to
execute and then calls the global directly. This avoids the queue-drain abort risk
(RESEARCH §3) and lets the SDK observe the DOM synchronously around each call.

**Not supported by loader**: knowing which loader version is on the page (RESEARCH Q4).
The SDK will document a tested loader date instead.

---

## 5. Render and the instance lifecycle

```
render() called
  ├─ SSR? ........................ reject SSR_UNAVAILABLE
  ├─ validate options ............ reject INVALID_OPTIONS
  ├─ resolve mount ............... reject MOUNT_NOT_FOUND
  ├─ existing instance here? ..... reject ALREADY_MOUNTED, or destroy it (onExisting: 'replace')
  ├─ await client.load() ......... may reject with any loader error
  ├─ call window.HelpCenter('render', loaderOptions)
  ├─ diff container iframes ...... reject RENDER_FAILED if none appeared
  └─ resolve HelpCenterInstance   state = 'mounted'

'mounted' ──HC_EMBED_READY──▶ 'ready'
'mounted' ──readyTimeoutMs──▶ 'timed-out' ──HC_EMBED_READY──▶ 'ready'   (late ready still counts)
any state ──destroy()───────▶ 'destroyed'
```

Validation (SDK layer, mirrors the loader's own checks so failures become typed errors)

- `tenantSlug`, `portalId`, `treeId`: non-empty strings. The loader only checks truthiness;
  the SDK is stricter so a number or whitespace cannot slip into a URL path.
- `mount`: a string that resolves via `document.querySelector`, or an `Element`. Anything
  else is `INVALID_OPTIONS`. A non-matching selector is `MOUNT_NOT_FOUND`.
- `filterTags`, `categoryTags`: arrays of strings if given.
- Note: pre-validation means the loader's `render_missing_options` and `mount_not_found`
  beacons are never sent for SDK users. Owner decision needed; see §12.

What the SDK hands to the loader

- A fresh object, never the caller's. The loader keeps a reference to what it receives
  (RESEARCH §2), so passing a copy means later mutation by the host cannot change the
  handshake. `instance.options` is a frozen copy for the same reason.
- `mount` as the resolved element.
- `token`, `refreshToken`, `onRefreshToken` as SDK wrapper functions (see §7). A string
  `refreshToken` is also wrapped, so every credential path is observable.
- `filterTags`, `categoryTags`, `user`, `formInitializers` as shallow copies.

Recovering the instance id (**Assumption**, RESEARCH §6 and Q5)

- The loader appends the iframe synchronously inside `render`. The SDK records the
  container's iframes before the call, finds the one new iframe after, and reads the
  `instanceId` query parameter from its `src`. If no new iframe appears, `RENDER_FAILED`.
  If the parameter is missing, `LOADER_INCOMPATIBLE`.

Ready detection (**Assumption**, RESEARCH §5)

- The SDK adds one `message` listener per client. It accepts a message only when
  `event.origin === crmOrigin`, `event.source === instance.iframe.contentWindow` and
  `event.data.instanceId === instance.id`. The same checks the loader uses.
- `HC_EMBED_READY` sets state `ready` and emits `ready`. `HC_TOKEN_REFRESH_REQUEST` emits
  `refresh-requested`. Every accepted message also emits `message` so hosts can react to
  message types added later (RESEARCH Q8) without an SDK release.
- The SDK never posts messages to the iframe. All host-to-iframe traffic stays the loader's.

---

## 6. Configuration and defaults

| Setting               | Default | Notes                                                              |
| --------------------- | ------- | ------------------------------------------------------------------ |
| `loaderUrl`           | none    | Required. Never hardcoded.                                         |
| `loader.timeoutMs`    | 10000   | Script load watchdog.                                              |
| `loader.retries`      | 2       | Three attempts in total.                                           |
| `loader.retryDelayMs` | 500     | Exponential: 500, 1000.                                            |
| `loader.nonce`        | none    | Needed when the host enforces a nonce-based `script-src`.          |
| `readyTimeoutMs`      | 15000   | Same as the loader's `READY_TIMEOUT_MS`, so SDK and beacons agree. |
| `credentialTimeoutMs` | 10000   | Guards the unbounded awaits in the loader (RESEARCH risk 12).      |
| `onExisting`          | throw   | See double mount.                                                  |
| `debug`               | false   |                                                                    |

Things that are **not configurable** because the loader fixes them: the script id, the iframe
URL path, the `tags[]` and `visibility` parameters, iframe attributes and styles, the beacon
endpoint, and the loader's own 15 s timer.

---

## 7. Credentials

Every credential option is wrapped by the SDK before it reaches the loader.

- A string `token` becomes `() => token`. The loader ignores string tokens, so this is the
  only way to honour the option. Pending RESEARCH Q11 on whether the backend wants it.
- A string `refreshToken` becomes `() => refreshToken`. The loader accepts both forms; the
  function form is chosen so the SDK can observe it.
- Each wrapper starts a timer of `credentialTimeoutMs`, calls the host function, and:
  - on a value: emits `credential-resolved` and returns the value, normalising `undefined`
    to `null`;
  - on rejection: emits `credential-error`, then rethrows so the loader does exactly what it
    does today (warn, record in `problems`, send `null`);
  - on timeout: emits `credential-error` with `timedOut: true` and rejects with a
    `HelpCenterError` whose message is what the loader will forward as `detail`.
- `onRefreshToken` is not deduplicated by default. The loader may call it concurrently
  (RESEARCH §7). The SDK documents this and recommends the host memoise in-flight refreshes.

**Not supported by loader**

- Pushing a new token or user to a live instance. `HC_SET_CONTEXT` is only sent in reply to
  `HC_EMBED_READY`. Until RESEARCH Q7 is answered, changing context means `reload()`
  (re-runs the handshake with the same wrappers, which call the host's functions again) or
  destroy and render.
- Knowing whether the loader actually sent `HC_SET_CONTEXT`. Host-to-iframe messages are not
  observable from the host window. The SDK infers success from `credential-resolved`.
- Observing the embed's reaction to `HC_TOKEN_REFRESH_FAILED` (RESEARCH Q13).

---

## 8. Events

| Event                 | When                                               | Payload                          |
| --------------------- | -------------------------------------------------- | -------------------------------- |
| `ready`               | First and every `HC_EMBED_READY` for this instance | `{ readyAfterMs }`               |
| `timeout`             | `readyTimeoutMs` elapsed with no ready             | `{ waitedMs }`                   |
| `refresh-requested`   | `HC_TOKEN_REFRESH_REQUEST` observed                | `{}`                             |
| `credential-resolved` | A wrapper returned a value                         | `{ step, durationMs, hasValue }` |
| `credential-error`    | A wrapper threw or timed out                       | `{ step, error, timedOut }`      |
| `message`             | Any accepted message from this instance's iframe   | `{ type, data }`                 |
| `destroyed`           | `destroy()`, `destroyAll()` or replacement         | `{ reason }`                     |

Handlers run synchronously in subscription order. A throwing handler is caught, logged when
`debug` is on, and never affects the loader or other handlers.

**Not supported by loader**: an `error` event for the loader's own failures. They go to the
console and the beacon only. The SDK can surface everything it validates itself plus
credential failures; it cannot surface `iframe_error` (which rarely fires anyway) or the
loader's `unknown_method`.

---

## 9. Error types

All errors are `HelpCenterError` with a `code`, a message, an optional `hint` and `cause`.

| Code                  | Thrown by                  | Meaning and hint                                                                      |
| --------------------- | -------------------------- | ------------------------------------------------------------------------------------- |
| `SSR_UNAVAILABLE`     | `load`, `render`           | No `window`/`document`. Call from a client-side effect.                               |
| `INVALID_CONFIG`      | `createHelpCenter`, `load` | `loaderUrl` missing or not absolute http(s).                                          |
| `INVALID_OPTIONS`     | `render`                   | A required option is empty or the wrong type. Names the option.                       |
| `MOUNT_NOT_FOUND`     | `render`                   | Selector matched nothing. Hint: render after the element exists.                      |
| `ALREADY_MOUNTED`     | `render`                   | This client has a live instance in that container. Hint: `onExisting`.                |
| `LOADER_LOAD_FAILED`  | `load`, `render`           | Script `error` after all retries. Hint: check `script-src` and the URL.               |
| `LOADER_TIMEOUT`      | `load`, `render`           | No `load` event after all retries.                                                    |
| `LOADER_CONFLICT`     | `load`, `render`           | A loader from another origin is already on the page.                                  |
| `LOADER_INCOMPATIBLE` | `load`, `render`           | Script ran but did not define `window.HelpCenter`, or the iframe has no `instanceId`. |
| `RENDER_FAILED`       | `render`                   | The loader did not append an iframe. Hint: see console for the loader's message.      |
| `READY_TIMEOUT`       | `waitForReady`             | Not thrown by `render`. Hint: give the container a height; check `frame-ancestors`.   |
| `INSTANCE_DESTROYED`  | `waitForReady`, `reload`   | Instance was destroyed before the operation completed.                                |

`createHelpCenter` only throws synchronously for `INVALID_CONFIG`, and only if `loaderUrl`
is not a string. URL parsing is deferred to `load()` so module-scope calls stay side-effect
free under SSR.

---

## 10. Edge-case behaviour

Double mount

- Same client, same container: `ALREADY_MOUNTED` by default. With `onExisting: 'replace'`
  the old instance is destroyed (event `destroyed` with reason `replace`) and the new one is
  rendered.
- Same container, different client or an iframe the host rendered through the raw loader:
  the SDK cannot see it in its registry and will add a second iframe, exactly as the loader
  does. Documented as unsupported.
- `render()` called twice before the first resolves: the second call waits for the first
  `load()`, then hits the `ALREADY_MOUNTED` check.

Missing element

- Selector string with no match: `MOUNT_NOT_FOUND` before any loader call.
- Element that is not attached to the document: accepted, because the loader accepts it and
  the iframe will load once the element is attached. Hint logged when `debug` is on.
- Element removed from the DOM later: the SDK does not watch for this. The instance stays
  `mounted` or `ready` until `destroy()`. A `MutationObserver` could be added if wanted.

Script load failure

- Retries with backoff as in §4, then rejects. All `render()` calls waiting on that load
  reject with the same error. A later `render()` retries from scratch.
- A script that loads but throws inside its IIFE (for example, RESEARCH risk 2) fires `load`
  and leaves `window.HelpCenter` undefined. That is `LOADER_INCOMPATIBLE`, not retried,
  because retrying the same script would throw again.

Timeout

- Independent of the loader's timer. The SDK's timer emits `timeout`, sets state
  `timed-out`, and keeps the message listener alive. A late `HC_EMBED_READY` moves the
  instance to `ready` and emits `ready`. This matches the loader, which also handles a late
  ready (RESEARCH §5).
- No automatic retry. Automatic reloads would multiply beacons and credential calls without
  any evidence the second attempt differs. Hosts retry explicitly with `reload()`.

Retry (`reload()`)

- Sets state back to `mounted`, restarts the ready timer, and assigns `iframe.src` to its
  current value, which makes the browser reload the frame. The loader's registry entry is
  untouched, and the loader handles the new `HC_EMBED_READY` as a repeat (RESEARCH §5).
- **Assumption**: the embed posts `HC_EMBED_READY` on every load, not only the first in a
  browsing session. If the backend says otherwise, `reload()` becomes destroy and render.
- Resolves when the reload has been issued, not when ready. Chain `waitForReady()`.

Destroy

- Calls `window.HelpCenter('destroy', id)`, which removes the iframe and the loader's
  registry entry. Then clears the SDK timer, drops the instance from `client.instances`,
  emits `destroyed`, and removes all handlers. Any in-flight `waitForReady` rejects with
  `INSTANCE_DESTROYED`. Pending credential wrappers still run to completion but emit nothing.
- If the loader global has been replaced by a second loader load (RESEARCH risk 15), the
  loader's `destroy` is a silent no-op. The SDK then removes the iframe itself so the DOM is
  at least clean, and logs this when `debug` is on.

Several trees of one portal (SDK layer, verified by `tests/multi-tree.test.ts` and e2e)

- Each `render()` is one loader instance. The loader's registry is keyed by instance id and
  its message router checks `event.source` against that instance's iframe (RESEARCH §6), and
  the SDK applies the same two checks. So a message that carries tree A's id but comes from
  tree B's iframe is dropped by both.
- Ready state, the ready timer, `reload()`, `destroy()`, credential wrappers and every event
  belong to exactly one instance. Destroying one tree leaves the client's single `message`
  listener in place for the others.
- A credential function shared through `portal()` is wrapped separately for each tree, so the
  host function runs once per tree per ready signal and `credential-*` events land on the tree
  that triggered the call.
- Two trees still need two containers; the one-instance-per-container rule is unchanged.

Page with the host's own snippet

- If the host already placed `<script id="hc-loader-script">` from the same origin, the SDK
  attaches to it and never injects a second tag. If the host's stub queue still has entries,
  the loader will drain them; the SDK does not interfere.

---

## 11. Usage examples

Minimal

```ts
import { createHelpCenter } from '@actimo360/web-sdk';

const helpCenter = createHelpCenter({
  loaderUrl: import.meta.env.VITE_HELP_CENTER_LOADER_URL
});

const instance = await helpCenter.render({
  tenantSlug: 'acme',
  portalId: 'support',
  treeId: 'getting-started',
  mount: '#help-center'
});

await instance.waitForReady();
```

Authenticated with token refresh

```ts
const instance = await helpCenter.render({
  tenantSlug: 'acme',
  portalId: 'support',
  treeId: 'billing',
  mount: document.getElementById('help')!,
  user: { id: session.userId, email: session.email },
  token: () => auth.getAccessToken(), // called on every HC_EMBED_READY
  refreshToken: () => auth.getRefreshToken(), // sent to the embed alongside the token
  onRefreshToken: () => auth.renewAccessToken(), // called when the embed gets a 401
  filterTags: ['enterprise'],
  categoryTags: ['billing', 'invoices'],
  formInitializers: { accountId: session.accountId }
});

instance.on('credential-error', ({ step, error }) => {
  monitoring.capture(error, { step });
});
```

Handling failure

```ts
import { HelpCenterError } from '@actimo360/web-sdk';

try {
  const instance = await helpCenter.render(options);
  await instance.waitForReady();
} catch (err) {
  if (err instanceof HelpCenterError) {
    switch (err.code) {
      case 'MOUNT_NOT_FOUND':
      case 'READY_TIMEOUT':
        showFallbackLink();
        break;
      default:
        console.error(err.code, err.message, err.hint);
    }
  }
}
```

Several trees on one page

```ts
const [faq, guides] = await Promise.all([
  helpCenter.render({ ...base, treeId: 'faq', mount: '#faq' }),
  helpCenter.render({ ...base, treeId: 'guides', mount: '#guides' })
]);
```

Several trees of one portal with shared defaults

```ts
const support = helpCenter.portal({
  tenantSlug: 'acme',
  portalId: 'support',
  user: { id: session.userId },
  token: () => auth.getAccessToken()
});
const [faq, guides] = await Promise.all([
  support.render({ treeId: 'faq', mount: '#faq' }),
  support.render({ treeId: 'guides', mount: '#guides', filterTags: ['enterprise'] })
]);
support.getInstance('faq')?.reload(); // one tree
support.destroyAll(); // this portal only
```

React

```tsx
function HelpCenter({ treeId }: { treeId: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    let instance: HelpCenterInstance | undefined;
    helpCenter
      .render({ tenantSlug, portalId, treeId, mount: ref.current })
      .then((i) => {
        instance = i;
      })
      .catch(reportError);
    return () => instance?.destroy();
  }, [treeId]);

  return <div ref={ref} style={{ height: 600 }} />;
}
```

Next.js app router (SSR-safe)

```ts
// lib/help-center.ts — imported by server and client components alike; nothing runs here.
import { createHelpCenter } from '@actimo360/web-sdk';
export const helpCenter = createHelpCenter({
  loaderUrl: process.env.NEXT_PUBLIC_HELP_CENTER_LOADER_URL!
});
```

```tsx
'use client';
// components/HelpCenter.tsx — same as the React example above.
```

Replacing a tree in place

```ts
const next = await helpCenter.render({ ...options, treeId: 'other', onExisting: 'replace' });
```

Retry after a timeout

```ts
const instance = await helpCenter.render(options);
try {
  await instance.waitForReady();
} catch (err) {
  if (err instanceof HelpCenterError && err.code === 'READY_TIMEOUT') {
    await instance.reload();
    await instance.waitForReady({ timeoutMs: 30000 });
  }
}
```

---

## 12. Decisions needed from the owner

1. **Pre-validation versus loader beacons.** The SDK rejecting `MOUNT_NOT_FOUND` and
   `INVALID_OPTIONS` locally means the CRM never receives those beacons for SDK users. The
   alternative is to call the loader anyway, let it beacon, then detect the missing iframe
   and reject `RENDER_FAILED` with a less specific message. Recommendation: pre-validate; the
   SDK's typed errors are worth more to hosts than those two beacons are to the CRM.
2. **Instance id from the iframe `src`.** Everything about `destroy`, `ready` and events
   depends on this. It needs the backend's blessing (RESEARCH Q5) or a loader change.
3. **`reload()`** depends on the embed re-sending ready on reload. Keep, or replace with
   destroy and render?
4. **String `token` wrapping.** Keep as a convenience, or reject strings to stay closer to
   the loader?
5. **Package name** and whether to ship CJS alongside ESM.

## 13. Summary of what the loader cannot support

- Changing any option on a live instance without a reload or re-render.
- Observing host-to-iframe messages, including whether context was sent.
- An error signal for a blocked or failed frame beyond the timeout.
- Detecting the loader version.
- Custom iframe attributes, `sandbox`, classes or styles.
- Setting `visibility` independently of `user`.
- More than one CRM origin per page.
- Deduplicating concurrent `onRefreshToken` calls (the SDK could add it; see §7).
