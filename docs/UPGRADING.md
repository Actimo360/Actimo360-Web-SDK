# Upgrade guide

How to move to each major version of `@actimo360/web-sdk`, and how versions are managed.

## Versioning policy

- **Major**: a change that can break an existing host. Removing or renaming an export, option,
  event or error code; changing a default; or supporting a loader whose message contract
  changed incompatibly.
- **Minor**: new options, events, error codes or helpers. Existing code keeps working.
- **Patch**: bug fixes and documentation. No behaviour a host could rely on changes.
- A deprecated API keeps working for at least one minor release and logs a `console.warn` once
  per page when `debug` is on. The changelog entry names the replacement.
- Each release states the loader date it was tested against in `CHANGELOG.md`. The CRM's loader
  is deployed independently; if a loader change breaks the SDK, that is fixed in a patch where
  possible and called out as a major otherwise.

Run `npm outdated @actimo360/web-sdk` to see the installed and latest versions, and read the
section for every major you cross.

## From the raw loader snippet to 1.0.0

1.0.0 is the first release. The only thing to migrate from is a hand-written integration of the
CRM's `loader.js`. This table maps each piece of such a snippet to the SDK.

| Raw snippet                                                                                          | SDK                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `<script id="hc-loader-script" src="https://crm/.../loader.js">`                                     | `createHelpCenter({ loaderUrl: 'https://crm/.../loader.js' })`. The SDK injects the tag. If you keep yours, the SDK attaches to it. |
| The stub `window.HelpCenter = function () { (HelpCenter.q = HelpCenter.q \|\| []).push(arguments) }` | Not needed. The SDK waits for the script to execute and calls the global directly.                                                  |
| `HelpCenter('render', { tenantSlug, portalId, treeId, mount })`                                      | `await client.render({ tenantSlug, portalId, treeId, mount })`. Same option names.                                                  |
| `HelpCenter('render', { ..., filterTags, categoryTags, user, formInitializers })`                    | Same names on `render()`. All are typed and validated.                                                                              |
| `token: () => ...`                                                                                   | Same. A plain string is also accepted and wrapped for you.                                                                          |
| `refreshToken`, `onRefreshToken`                                                                     | Same names and semantics.                                                                                                           |
| `HelpCenter('destroy', id)` (id was not obtainable)                                                  | `instance.destroy()`.                                                                                                               |
| Watching the console for `[HelpCenter]` errors                                                       | `HelpCenterError` with a `code`, plus `timeout` and `credential-error` events.                                                      |
| Nothing                                                                                              | `instance.waitForReady()`, `reload()`, `on('ready')`.                                                                               |

Behaviour that is the same under the SDK, because the loader defines it:

- The iframe fills its container with `!important` styles. Give the mount a height.
- `user` presence selects the authenticated view; the SDK does not add a separate switch.
- The loader's own diagnostic beacons to the CRM still fire for problems the loader detects.
  Problems the SDK catches before calling the loader (bad options, missing mount) do not reach
  the CRM; they reach you as errors instead.

Behaviour that changes:

- Rendering twice into one container used to add a second iframe. The SDK rejects with
  `ALREADY_MOUNTED` unless you pass `onExisting: 'replace'`.
- Mutating the options object after render used to affect later handshakes. The SDK passes the
  loader a copy; re-render to change anything.
- A credential function that never settles used to stall the handshake silently. The SDK
  rejects it after `credentialTimeoutMs` and emits `credential-error`.

Steps:

1. `npm install @actimo360/web-sdk`.
2. Replace the snippet with `createHelpCenter()` in a module that runs once.
3. Replace each `HelpCenter('render', ...)` with `await client.render(...)` and keep the
   returned instance.
4. Call `instance.destroy()` where the page or component unmounts.
5. Add the CSP entries in the README if you tightened your policy after the snippet was added.
   They are the same as before; the SDK adds no new network destinations.

## Future majors

Each major will add a section here with: what broke, why, a before-and-after snippet for each
change, and the codemod or search pattern to find affected call sites.
