---
'@actimo360/web-sdk': major
---

New API, shared with the Kotlin and Swift SDKs. The SDK now creates the iframe and exchanges
the messages with the Help Center page itself. It no longer loads the CRM's `loader.js`.

```ts
const helpCenter = new Actimo360()
  .helpCenter({ tenantSlug, portalId, treeId })
  .user({ email: 'alex@example.com' })
  .addCategoryTags('vip')
  .mount('#help-center-portal')
  .render();
```

Added

- `new Actimo360()`. Both Actimo360 servers are built in, so an app never types an address.
  `new Actimo360({ env: 'dev' })` chooses the test server; the live server (`'prod'`) is the
  default.
- A file for a plain `<script>` tag, `dist/index.iife.js`, which the npm CDNs (jsDelivr, unpkg)
  serve. It defines one global, `Actimo360SDK`, with the same exports as the package.
- The type `EventEmitter<Events>`. `HelpCenter` extends `EventEmitter<HelpCenterEvents>`, which
  types `on()` and `off()`.
- `actimo360.helpCenter({ tenantSlug, portalId, treeId })`. The same ids give the same Help
  Center.
- On the Help Center: `user()`, `addCategoryTags()`, `removeCategoryTags()`, `addFilterTags()`,
  `removeFilterTags()`, `token()`, `refreshToken()`, `onRefreshToken()`, `formInitializers()`,
  `mount()`, `render()`, `unmount()`, `destroy()`, `on()`, `off()` and `state`.
- The events `ready`, `error` and `destroy`. `destroy` fires once, when `destroy()` is called.
- Every setting can change while the Help Center is on the screen. A new user, tokens,
  category tags and form values are sent as a message. Filter tags, and a guest logging in or
  a user logging out, reload the page.
- A token given as text is forgotten when the user changes, and a token still loading for the
  old user is thrown away.
- Requests for a new token that arrive together call `onRefreshToken` once. When
  the user changes during a renewal, the page is answered at once.
- A Help Center whose mount element was removed without `unmount()` is shown again by the next
  `mount()` or `render()`.
- Reloads do not add steps to the browser's Back button.
- `user()` checks every value and names the wrong field.

Removed

- `createHelpCenter()`, `initActimo360()`, `client.render()`, `client.portal()`,
  `client.getHelpCenter()`, `client.load()`, `client.destroyAll()`, the `loaderUrl` option and
  every type that belonged to them.
- The instance functions `waitForReady()` and `reload()`, and the events `timeout`,
  `refresh-requested`, `credential-resolved`, `credential-error`, `destroyed` and `message`.
  Use `on('ready')`, `on('error')` and `on('destroy')`.
- The error codes `ALREADY_MOUNTED`, `LOADER_LOAD_FAILED`, `LOADER_TIMEOUT`, `LOADER_CONFLICT`,
  `LOADER_INCOMPATIBLE`, `RENDER_FAILED`, `READY_TIMEOUT` and `CREDENTIAL_TIMEOUT`. `CREDENTIAL_FAILED` is new.
- Every time limit. The SDK waits for the page to open and for the token functions as long as
  they take, and reports nothing while it waits. An app that wants a limit sets its own: a
  timer that is cleared on `ready` (README, "If it never opens"), and token functions that
  reject when they take too long.
- The portal and fluent builder APIs that were prepared for 1.1.0 and never released. Their
  A page shows several Help Centers by giving different ids; chaining replaces the builder.
- The type `MaybePromise`. `TokenProvider` spells out what a token function may return.

Changed

- `User` is now typed: `email`, `phone`, `name`, `externalId`, `metadata`. Other
  fields are rejected.
- Runtime failures arrive through the `error` event. Without a listener they go to
  `console.error`.
- The SDK does not send the loader's problem reports to the server and does not add the
  loader's diagnostics to `HC_SET_CONTEXT`. It does send `filterTags` there, as the loader does.
- The built files are minified, which halves their size (about 5 kB gzipped). Source maps are
  included, so errors still point at readable code.

A page that already uses the `loader.js` snippet keeps working. The SDK does not touch
`window.HelpCenter`.

Contract: the Help Center page's messages as served on 2026-12-28, recorded in
docs/SDK_GUIDE.md section 10.
