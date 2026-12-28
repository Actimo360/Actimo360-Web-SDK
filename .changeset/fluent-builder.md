---
'@actimo360/web-sdk': minor
---

Fluent style for rendering one tree.

- `initActimo360(config)` returns the same client as `createHelpCenter(config)`.
- `client.getHelpCenter(tenantSlug, portalId, treeId)` returns a `HelpCenterBuilder` with
  `withFilterTags`, `withTicketTags` (the `categoryTags` option), `withUser`,
  `withFormInitializers`, `withToken`, `withTokenAsync`, `withRefreshToken`,
  `withRefreshTokenAsync`, `withOnRefreshToken` and `withOnRefreshTokenAsync`. The chain ends
  with `render(mount, { readyTimeoutMs?, credentialTimeoutMs?, onExisting? })`, which goes
  through `client.render()`.
- New exported types: `HelpCenterBuilder`, `BuilderRenderOptions`.

Existing behaviour is unchanged. Loader contract: unchanged.
