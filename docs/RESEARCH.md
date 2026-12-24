# Help Center loader research

Analysis of the CRM's `loader.js`, the script the Actimo360 Web SDK will wrap.

Source analysed: the loader as shared by the SDK owner on 2026-12-23 (278 lines, IIFE,
`// @ts-nocheck` header). No copy is kept in this repository. On 2026-12-24 the loader served
at `https://dash.actimo360.com/sdk/loader.js` and by the development CRM was byte-identical
(8673 bytes) to the analysed version, and the SDK rendered a real tree through it end to end. Facts below were read directly
from that code. Anything not visible in the code is marked as an assumption or a question.

Legend used throughout:

- **Fact**: visible in the loader code, or standard browser behaviour.
- **Assumption**: likely, but not provable from the loader alone.
- **Question**: needs an answer from the backend (CRM) team.

---

## 1. Bootstrapping and configuration

Facts

- The loader is an IIFE. It runs synchronously the moment the script executes. It has no
  exported module, no version string and no feature flags.
- It locates its own tag with `document.getElementById('hc-loader-script')`. The CRM origin is
  `new URL(scriptTag.src).origin`. If no element has that id, it falls back to
  `window.location.origin`, which is the host page, not the CRM.
- The CRM origin is used for three things: the iframe URL, the `/sdk/log` beacon, and both
  sides of the postMessage origin check.
- The only tunable constant is `READY_TIMEOUT_MS = 15000`. Nothing can be configured from
  outside: no global config object, no data attributes on the script tag are read.
- The script accesses `document` and `window` at top level. It cannot be executed in Node or
  during server rendering.

Assumptions

- The host snippet is expected to give the tag `id="hc-loader-script"`. The SDK will have to
  set that id if it injects the tag itself.
- The script is served from a fixed path on the CRM origin. The path is unknown.

---

## 2. Supported commands and options

Facts

- Public surface is one global: `window.HelpCenter(method, ...args)`. It dispatches to an
  internal object with exactly two methods, `render` and `destroy`. Any other method name logs
  `console.warn` and sends an `unknown_method` beacon. Nothing is thrown.
- `window.HelpCenter(...)` always returns `undefined`. Neither command returns a value.

### `render(options)`

| Option             | Required | Accepted type                      | What the loader does with it                                                                         |
| ------------------ | -------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `tenantSlug`       | yes      | truthy value, URI-encoded          | Path segment of the iframe URL                                                                       |
| `portalId`         | yes      | truthy value, URI-encoded          | Path segment of the iframe URL                                                                       |
| `treeId`           | yes      | truthy value, URI-encoded          | Path segment of the iframe URL                                                                       |
| `mount`            | yes      | CSS selector string, or a Node     | Container the iframe is appended to. Strings go through `document.querySelector`.                    |
| `filterTags`       | no       | array                              | Each entry appended as a `tags[]` query param. Also sent in `HC_SET_CONTEXT`. Non-arrays ignored.    |
| `categoryTags`     | no       | anything                           | Sent in `HC_SET_CONTEXT` only. Not in the URL.                                                       |
| `user`             | no       | object                             | Presence sets `visibility=authenticated` in the URL. Sent in `HC_SET_CONTEXT` as given, else `null`. |
| `token`            | no       | function (sync or async)           | Awaited on `HC_EMBED_READY`. A string is ignored and `null` is sent.                                 |
| `refreshToken`     | no       | function (sync or async) or string | Awaited or used as-is on `HC_EMBED_READY`. Sent to the iframe as `refreshToken`.                     |
| `onRefreshToken`   | no       | function (sync or async)           | Called each time the iframe sends `HC_TOKEN_REFRESH_REQUEST`.                                        |
| `formInitializers` | no       | object                             | Sent in `HC_SET_CONTEXT` as given, else `{}`. Only its keys are logged.                              |

- Validation is a truthiness check on the four required options. Empty strings and `0` fail.
  Failure logs `console.error`, sends `render_missing_options`, and returns.
- A selector that matches nothing logs `console.error`, sends `mount_not_found`, and returns.
- A `mount` that is an object but not a Node passes validation. `container.appendChild` then
  throws a `TypeError` out of `render`. That exception propagates to the caller, or aborts the
  queue drain if it happens during bootstrap.
- The options object is stored by reference. The loader reads `token`, `refreshToken`,
  `onRefreshToken`, `user`, `filterTags`, `categoryTags` and `formInitializers` from it again
  on every `HC_EMBED_READY` and every refresh request. Mutating the object after `render`
  changes what later handshakes send. The URL is fixed at render time.
- The iframe URL is `{CRM_ORIGIN}/embed/{tenantSlug}/{portalId}/{treeId}` with query params
  `instanceId`, `tags[]` (repeated) and `visibility` (`public` or `authenticated`).

### `destroy(instanceId)`

- Clears the ready timer, removes the iframe from its parent, deletes the registry entry.
- Unknown ids are a silent no-op.
- Does not message the iframe, does not remove the window `message` listener, does not touch
  the container beyond removing the iframe.

---

## 3. How the command queue works

Facts

- Before overwriting the global, the loader reads `window.HelpCenter.q`. If `window.HelpCenter`
  or `.q` is absent it uses an empty array.
- It then assigns the real dispatcher to `window.HelpCenter` and drains the queue with
  `shift()` in insertion order, calling the dispatcher for each entry. Each entry is
  destructured as `[method, ...args]`, so any iterable whose first item is the method name
  works, including an `arguments` object.
- The queue is read exactly once, during bootstrap. The new `window.HelpCenter` function has
  no `.q` property. Anything the host pushes to `window.HelpCenter.q` after the loader ran
  throws `TypeError: Cannot read properties of undefined` in the host's code.
- Draining is synchronous and happens after the `message` listener is installed, so a queued
  `render` cannot miss an early `HC_EMBED_READY`.
- An exception from any queued call stops the drain. Entries after it are left in the array
  and never run, and the loader's own IIFE terminates with the exception.

Verified 2026-12-24 (from the owner's existing integration)

- The host snippet is the stub pattern: `w.HelpCenter = w.HelpCenter || function () {
(hc.q = hc.q || []).push(arguments) }`, then a `<script id="hc-loader-script" async>` is
  inserted before the first script tag, or appended to `<head>` when there is none.

---

## 4. DOM and global side effects

Facts

- Writes `window.HelpCenter`, replacing whatever was there.
- Adds one `message` listener on `window` per execution. It is never removed.
- Keeps a module-private `Map` of instances and a counter. Neither is reachable from outside.
- Per `render`: creates one `<iframe>` and appends it to the container. Existing children of
  the container are left in place. The iframe gets `title="Help Center"`, `loading="lazy"`,
  `allow="clipboard-write"`, and inline styles with `!important` for `width:100%`,
  `height:100%`, `border:0`, `display:block`, `margin:0`, `padding:0`. No `sandbox`, `name`,
  `referrerpolicy` or `id` attribute is set.
- Because the iframe is `height:100%`, the host must give the mount container an explicit
  height or the iframe collapses.
- Network: a `GET {CRM_ORIGIN}/sdk/log?d=<json>` via `new Image().src` for each reported
  problem. No `fetch`, XHR or `sendBeacon` is used anywhere.
- Console: `console.error` for render failures, `console.warn` for token resolution failures
  and unknown methods.
- Loading the script twice installs a second listener and a second, empty registry. Instances
  from the first run can no longer be destroyed through the new global. The second run finds
  no `.q` and drains nothing.

---

## 5. Error and ready signals

Facts

- The host gets no callbacks. There is no `onReady`, `onError`, promise, DOM event or return
  value. Every outcome is visible only through console output, the `/sdk/log` beacon, or by
  observing postMessage traffic and the DOM independently.
- Ready: the iframe posts `{ type: 'HC_EMBED_READY', instanceId }`. The loader marks the
  instance ready, clears the timer, resolves tokens and replies with `HC_SET_CONTEXT`.
- A `HC_EMBED_READY` that arrives after the 15 s timeout is still handled normally. The
  timeout only emits a beacon; it does not cancel or tear anything down.
- Repeated `HC_EMBED_READY` messages (for example the iframe reloading itself) are each
  handled in full: tokens are re-resolved and a fresh `HC_SET_CONTEXT` is sent. The `problems`
  array keeps growing across repeats.
- `iframe_not_ready` beacon fields: tenant, portal, tree, instance id, `waitedMs`,
  `iframeLoaded` (the iframe `load` event fired), `visible` (document visibility) and
  `inViewport` from `getBoundingClientRect`.
- The iframe `error` listener emits `iframe_error`. Browsers do not fire `error` on an iframe
  for HTTP errors, blocked frames or network failures; they fire `load`. This beacon will
  almost never fire in practice.
- If `token()` or `refreshToken()` never settles, `HC_SET_CONTEXT` is never sent and nothing
  reports it. There is no timeout around those awaits.

Beacon events: `render_missing_options`, `mount_not_found`, `iframe_not_ready`, `iframe_error`,
`unknown_method`. Each carries `event`, `host` (full `window.location.href`), `at` (ISO time)
and event-specific details.

Assumptions

- The SDK can learn the instance id and readiness by adding its own `message` listener and
  filtering on `event.origin === CRM_ORIGIN`, `event.data.type` and `event.data.instanceId`.
  The messages are delivered to all listeners on `window`, so this works without any loader
  change, as long as the message shapes stay stable.

---

## 6. Destroy, update and multiple instances

Facts

- Multiple instances are supported by design. Each `render` gets a unique
  `hc_inst_{timestamp}_{counter}` id, the registry is keyed by it, and the message router
  checks both the id and `event.source === iframe.contentWindow`. Rendering the same tree
  twice works and yields two independent iframes.
- `destroy` works, but the id it needs is never returned to the caller. The id is observable
  in two places only: the `instanceId` query parameter of the appended iframe's `src`, and the
  `instanceId` field of every message the iframe posts.
- There is no `update` command. URL-bound inputs (tenant, portal, tree, filter tags,
  visibility) can only change by `destroy` plus `render`. Context-bound inputs can be changed
  by mutating the original options object, but the loader only pushes them on the next
  `HC_EMBED_READY`; the host cannot trigger a push.

Assumptions

- The SDK can recover the id without loader changes by diffing the container's iframes before
  and after calling `render` (render appends synchronously) and parsing `instanceId` from the
  new iframe's `src`. Verified working against the production loader on 2026-12-24; it still
  relies on the id being in the URL, which is an implementation detail.
- Relying on mutation of the options object for updates is fragile and should not be a
  public SDK feature unless the backend team confirms it as a contract.

---

## 7. Token handling

Facts

- Three separate inputs exist. `token` is the access credential, resolved only if it is a
  function. `refreshToken` is a second credential value, resolved from a function or taken
  as a string. `onRefreshToken` is a callback the loader runs when the iframe asks for a new
  access token.
- All credential values are sent to the iframe inside postMessage payloads with target origin
  `CRM_ORIGIN`. The browser guarantees only a window at that origin receives them.
- On `HC_EMBED_READY`: `token()` is awaited, then `refreshToken()`. A rejection is caught,
  logged with `console.warn`, appended to `problems` as `{ step, error }`, and `null` is sent
  for that value. The handshake continues.
- On `HC_TOKEN_REFRESH_REQUEST`: if `onRefreshToken` is a function it is awaited and the
  result is sent as `HC_TOKEN_REFRESH_RESPONSE { token }`. A rejection sends
  `HC_TOKEN_REFRESH_FAILED { error: 'RENEWAL_REJECTED', detail }` where `detail` is the
  error message text. No handler sends `HC_TOKEN_REFRESH_FAILED { error: 'NO_REFRESH_HANDLER' }`.
- There is no deduplication. Several refresh requests in flight cause several
  `onRefreshToken` calls.
- `HC_SET_CONTEXT.loader` includes `gotToken` and `gotRefreshToken` booleans computed with
  `Boolean(value)`, so an empty string counts as missing. Only the `typeof` of each input and
  the keys of `user` and `formInitializers` are reported. Values are never logged.

Assumptions

- `token` is a bearer token the embed uses for CRM API calls. Its format is unknown.
- The embed holds the refresh token so it can renew on its own; `onRefreshToken` exists for
  hosts that prefer to keep refresh on their side. Why both paths exist is unclear.

---

## 8. CSP and CORS needs

Facts, host page

- `script-src` must allow the CRM origin for the loader. If the host uses an inline stub
  snippet, that snippet needs a nonce or hash.
- `frame-src` (or `child-src`) must allow the CRM origin for the iframe.
- `img-src` must allow the CRM origin, or the `/sdk/log` beacons are blocked. Blocking them
  does not break the loader; the failure is silent.
- `style-src` is not involved. The loader sets styles through the CSSOM
  (`style.setProperty`), which CSP does not restrict. No `unsafe-inline` is needed.
- `connect-src` is not involved. The loader never uses `fetch` or XHR.
- No `unsafe-eval` is needed.

Facts, CRM side

- The embed page must be served with `Content-Security-Policy: frame-ancestors` or
  `X-Frame-Options` that allows the host origins. The loader comment "a blocked frame (site
  not allowed)" indicates an allowlist exists.
- No CORS is needed for anything the loader does. A cross-origin `<script src>` without the
  `crossorigin` attribute needs no CORS headers. `postMessage` and image requests are
  CORS-exempt.

Assumptions

- If the embed uses cookies for session state, they need `SameSite=None; Secure`, and they
  will be partitioned or blocked under third-party cookie restrictions in Safari, Firefox and
  Chrome. The token handshake may exist precisely to avoid depending on cookies.

---

## 9. Risks

Ranked by how likely each is to hurt a host site or the SDK.

1. **Missing or mis-named script id.** Without `id="hc-loader-script"` the origin becomes the
   host page. The iframe then loads `{host}/embed/...` and beacons go to `{host}/sdk/log`.
   Nothing warns.
2. **Inline or src-less script tag with the right id.** `new URL('')` throws, the IIFE dies,
   `window.HelpCenter` is never defined, and the queue is never drained.
3. **No host-facing signals.** The SDK cannot report ready, failure or the instance id to
   its users without sniffing messages and the DOM.
4. **Instance id not returned.** `destroy` is unusable from the public surface.
5. **`.q` disappears after load.** Hosts that keep pushing to the queue crash.
6. **Exceptions during queue drain abort remaining commands.** One bad `mount` object stops
   every later `render`.
7. **Options stored by reference.** Accidental mutation changes later handshakes.
8. **Credentials cross into the iframe**, including the refresh token and error message
   strings. Acceptable only if the embed origin is fully trusted.
9. **Full host URL is sent in beacons and in `HC_SET_CONTEXT.loader.hostUrl`**, including
   query strings that may hold PII or tokens.
10. **Lazy iframe plus fixed 15 s timer** produces `iframe_not_ready` noise for off-screen
    embeds. The beacon includes `inViewport` to help filter, but the signal is still emitted.
11. **`iframe_error` almost never fires** for real failures, so a blocked frame is reported
    only via the timeout path.
12. **Unbounded awaits on `token()` and `refreshToken()`.** A hung promise silently stalls
    the handshake.
13. **Concurrent refresh requests** call `onRefreshToken` repeatedly.
14. **No loader version.** The SDK cannot detect which loader is on the page or whether the
    message contract has changed.
15. **Double load** leaks listeners and orphans instances.
16. **Container height.** `height:100%` on the iframe renders nothing if the host does not
    size the mount.
17. **`visibility` is derived from `user` presence alone.** A `user` object with no token
    still requests the authenticated view.

---

## 10. Questions for the backend team

Loader delivery

1. What is the canonical loader URL? Is it per tenant, versioned, and what are its cache
   headers?
2. What host snippet do you publish today? Is the `id="hc-loader-script"` requirement fixed?
3. Is loading the loader twice on one page supported, or should the SDK guard against it?
4. Will the loader expose a version string? The SDK needs one to state compatibility.

API shape

5. Can `render` return the instance id, or can the loader add `onReady` and `onError`
   callbacks or a DOM event? If not, is reading `instanceId` from the iframe `src` and from
   messages an acceptable contract the SDK may rely on?
6. Is mutating the options object after `render` an intended way to change context, or
   should the SDK treat the options as frozen?
7. Will the embed accept a host-initiated `HC_SET_CONTEXT` outside the ready handshake, to
   support an `update` command?
8. Does the embed post any messages other than `HC_EMBED_READY` and
   `HC_TOKEN_REFRESH_REQUEST`, such as height changes, navigation or analytics?
9. Is the `.q` queue expected to work after load, or only before?

Data shapes

10. What are the exact types of `token`, `user`, `formInitializers`, `categoryTags` and
    `filterTags`? Are there size or count limits on tags? _Partly answered by the CRM
    dashboard snippet (2026-12-24): `user` is unverified prefill such as `{ email, name }`;
    `filterTags` filters tree nodes when the portal enables `filterNodesByTags`;
    `categoryTags` are attached to tickets created from the Help Center; `token` is the
    session token for customer verification; `onRefreshToken` renews it on upstream 401s.
    `formInitializers` and limits remain open._
11. Should a string `token` be supported? The loader ignores it today.
12. What does the embed do when `visibility=authenticated` arrives with `token: null`?
13. What is the embed's behaviour after `HC_TOKEN_REFRESH_FAILED` for each error code?
14. Why do both `refreshToken` (value) and `onRefreshToken` (callback) exist? Which should
    the SDK recommend?

Security and operations

15. How are allowed host origins configured for `frame-ancestors`? Per tenant, per portal?
    What does a host see when blocked?
16. Does the embed depend on cookies or storage in the third-party context?
17. For `/sdk/log`: payload size limit, rate limits, retention, and is sending the full host
    URL acceptable under your privacy policy?
18. Does the embed need any `allow` permissions beyond `clipboard-write`?
19. Would a `sandbox` attribute on the iframe break the embed, and which flags would it need?
20. What backward compatibility do you commit to for message `type` names and payloads?
