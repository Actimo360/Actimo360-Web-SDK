---
'@actimo360/web-sdk': minor
---

Several trees of one portal with separate state per tree.

- `client.portal({ tenantSlug, portalId, ...sharedDefaults })` returns a `HelpCenterPortal`
  bound to one tenant and portal. `portal.render({ treeId, mount, ...overrides })` renders one
  tree with the portal's defaults underneath; `portal.instances`, `portal.getInstances(treeId)`,
  `portal.getInstance(treeId)` and `portal.destroyAll()` act on that portal only. A tree that
  passes a different `tenantSlug` or `portalId` rejects with `INVALID_OPTIONS`.
- `client.getInstances(filter?)` narrows live instances by `tenantSlug`, `portalId`, `treeId`
  and `container`.
- New exported types: `HelpCenterPortal`, `PortalOptions`, `TreeRenderOptions`, `InstanceFilter`.
- Tests prove that readiness, timeouts, messages, credential calls, `reload()` and `destroy()`
  of one tree never affect another tree of the same portal.

Fix folded in: `destroyAll()` now also cancels a `render()` that is waiting for a container
another render holds (`onExisting: 'replace'` issued while the first render is still loading).
It used to mount after everything else was destroyed. Such a render rejects with
`INSTANCE_DESTROYED` like one waiting for the loader.

Other existing behaviour is unchanged: `render()`, `instances`, `destroyAll()`, error codes and
events are as before. Loader contract: unchanged from the loader shared on 2026-12-23 and
verified byte-identical on 2026-12-24.
