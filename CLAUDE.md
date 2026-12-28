# Actimo360 Web SDK

A TypeScript npm package that wraps the Help Center embed loader so host sites get a typed,
documented, testable API instead of a bare global. The loader (`loader.js`) is owned by the
CRM team and lives in the CRM repository. It is not copied into this repo.

Status: the design in docs/DESIGN.md is approved and implemented in `src/`. Every change to
the public API still needs tests, docs and a changeset.

## Source of truth

The CRM's `loader.js` is the only authority on runtime behaviour. It is not stored here; the
owner pastes the current version into the conversation when it is needed.

- Never invent, assume or "fix" loader behaviour. If the loader does not clearly do something,
  ask the owner before designing around it.
- The section below records what the loader did when it was last shared. If a task depends on
  a detail that section does not cover, ask the owner for the current loader instead of
  guessing. When a newer loader is shared, update that section and note the change in the
  changeset of whatever SDK change follows.

## Hard rules

1. Strict TypeScript. `strict: true` plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`
   and `noImplicitOverride`. No `any`, no `@ts-ignore`, no non-null assertions in library code.
2. No hardcoded URLs, origins, tenant slugs, portal ids, tree ids or script ids in library code.
   Every such value comes from SDK options. Tests may use obvious placeholder values.
3. Minimal runtime dependencies. Target zero. Adding one needs the owner's approval and a
   written reason in the PR.
4. Safe to import under SSR. Nothing at module scope may touch `window`, `document`,
   `navigator` or `location`. Browser access happens only inside functions and is guarded.
   Importing the package in Node must not throw.
5. Every public API change ships with all three: tests, docs and a changeset. A PR missing any
   one of them is not done.
6. Semantic versioning is enforced through changesets. Breaking the public API or the message
   contract is a major. Additive options or methods are a minor. Everything else is a patch.
7. Compatibility: the SDK must work with any loader version it claims to support, and must not
   break a host page that already loads the loader by script tag. State the supported loader
   contract in the README.

## Quality criteria

Every change is judged on these, in this order of weight:

- Documentation: README, typed JSDoc on every export, a changelog from changesets.
- Feature completeness: everything the loader can do is reachable through the SDK, with types.
- Testing: unit tests for every public function, message handshake tests with a fake iframe
  window, and an SSR import smoke test.
- Ease of use: one import, sensible defaults, errors that say what to do.
- Safe updates: no silent behaviour change in a minor or patch; deprecate before removing.
- Semantic versioning and compatibility as described in the hard rules.

## What the loader does (from the loader as last shared by the owner)

Bootstrapping

- It finds its own script tag by `id="hc-loader-script"` and derives `CRM_ORIGIN` from that
  tag's `src`. Without the tag it falls back to `window.location.origin`.
- It defines `window.HelpCenter(method, ...args)`. Before the script loads, hosts can push
  `[method, ...args]` tuples onto `window.HelpCenter.q`; the loader drains that queue in order
  once it runs.
- Unknown methods log a console warning and report `unknown_method`. Nothing throws.

`render(options)`

- Required: `tenantSlug`, `portalId`, `treeId`, `mount`. `mount` is a CSS selector string or
  an element. Missing options or a mount that is not in the DOM log a console error, report
  `render_missing_options` or `mount_not_found`, and return. No exception, no return value.
- Optional: `filterTags` (array, also sent as `tags[]` query params), `categoryTags`,
  `user` (object; its presence sets `visibility=authenticated`, otherwise `public`),
  `token` (function only; a string token is ignored), `refreshToken` (function or string),
  `onRefreshToken` (function), `formInitializers` (object).
- Builds an iframe to `${CRM_ORIGIN}/embed/{tenantSlug}/{portalId}/{treeId}` with
  `instanceId`, `tags[]` and `visibility` query params. Path segments are URI-encoded.
- Iframe attributes: title "Help Center", `loading="lazy"`, `allow="clipboard-write"`, and
  `!important` styles for width 100%, height 100%, border 0, display block, margin 0, padding 0.
- Instance id is `hc_inst_${Date.now()}_${counter}`. It is stored in an internal registry and
  is not returned to the caller.
- Starts a 15 000 ms ready timer. If the iframe has not sent `HC_EMBED_READY` by then, it
  reports `iframe_not_ready` with viewport and visibility details. The iframe `error` event
  reports `iframe_error`.

`destroy(instanceId)`

- Clears the ready timer, removes the iframe from the DOM and drops the registry entry.
- Because `render` does not return the id, a host has no supported way to obtain it today.
  How the SDK exposes destroy is an open question for the owner, not something to work around.

Message protocol (all messages carry `instanceId`; the loader checks `event.origin` against
`CRM_ORIGIN` and `event.source` against the instance's iframe window; outgoing messages target
`CRM_ORIGIN`)

| Direction      | `type`                      | Payload                                                                                                 |
| -------------- | --------------------------- | ------------------------------------------------------------------------------------------------------- |
| iframe to host | `HC_EMBED_READY`            | none                                                                                                    |
| host to iframe | `HC_SET_CONTEXT`            | `token`, `refreshToken`, `user`, `filterTags`, `categoryTags`, `formInitializers`, `loader` diagnostics |
| iframe to host | `HC_TOKEN_REFRESH_REQUEST`  | none                                                                                                    |
| host to iframe | `HC_TOKEN_REFRESH_RESPONSE` | `{ token }` from `onRefreshToken()`                                                                     |
| host to iframe | `HC_TOKEN_REFRESH_FAILED`   | `error: 'RENEWAL_REJECTED'` plus `detail`, or `error: 'NO_REFRESH_HANDLER'`                             |

- On `HC_EMBED_READY` the loader awaits `token()` and `refreshToken()` if they are functions.
  A rejection is logged with console.warn, recorded in `problems`, and the value sent as null.
- The `loader` diagnostics object contains host URL, timings, booleans for which values were
  resolved, the problems list, and a secret-free description of the config (types and keys
  only, never values).

Out-of-band reporting

- `report(event, details)` sends a GET to `${CRM_ORIGIN}/sdk/log?d=<json>` by setting
  `new Image().src`. Events: `render_missing_options`, `mount_not_found`, `iframe_not_ready`,
  `iframe_error`, `unknown_method`. Failures to report are swallowed.

## Open questions (ask the owner; do not decide alone)

- Does the SDK inject the loader script tag itself, or require the host to include it? If it
  injects, where does the script URL come from (option, never a constant)?
- How should `destroy` get an instance id, given `render` returns nothing? Loader change, or
  SDK-side tracking of the iframe the loader appends?
- Is the loader versioned, and how does the SDK detect which version is on the page?
- Should the SDK accept a string `token` and wrap it in a function, given the loader ignores
  string tokens?
- What is the shape of `user`, `formInitializers` and `categoryTags`? The loader passes them
  through untyped.

## Repository layout

```
src/                  index.ts (entry), client, portal, builder (fluent API), instance, loader, credentials, options, emitter, env, errors, types
tests/                vitest; node env by default, `// @vitest-environment jsdom` per DOM test; helpers/fake-loader.ts mimics only verified loader behaviour
e2e/                  Playwright specs; server.mjs serves host (4173) and mock CRM (4174); fixtures/ hold the mock loader and embed page
scripts/              smoke-node.mjs (dist import without a DOM), integration-apps.sh (tarball into fresh Vite and Next.js)
docs/                 RESEARCH.md (loader analysis) and DESIGN.md (proposed API)
.changeset/           changesets config and pending changesets
dist/                 build output, git-ignored
```

## Tooling (set up, all passing on the empty entry point)

- Package manager: npm (pnpm is not installed on the dev machine). Node >= 20.
- Build: tsdown, `platform: 'neutral'`, ESM (`dist/index.js`) and CJS (`dist/index.cjs`) with
  `.d.ts` and `.d.cts`. Sourcemaps on. `exports` map covers `import` and `require` with types.
- Tests: vitest. `tests/ssr.test.ts` imports the entry in a DOM-less environment.
- Lint: eslint flat config with typescript-eslint `strictTypeChecked` and `stylisticTypeChecked`.
  In `src/`, `window`, `document`, `navigator` and `location` are restricted globals so SSR
  safety is enforced at lint time; use them only through a guarded helper.
- Format: prettier, tabs, single quotes, width 100. Markdown and JSON use two spaces.
- Package checks: `publint --strict` and `@arethetypeswrong/cli --pack`.
- Versioning: `@changesets/cli`, `access: public`, base branch `main`.

Scripts: `build`, `test`, `test:watch`, `test:e2e` (Chromium, Firefox, WebKit), `test:integration`
(needs network), `lint`, `typecheck`, `format`, `format:check`, `check:package` (build + publint +
attw + Node smoke), `check` (everything but e2e and integration), `changeset`, `version`, `release`.
Run `npm run check` before calling any task done; run `test:e2e` after touching client, instance,
loader or credentials. `tests/error-codes.test.ts` must have one scenario per error code.

Mock loader rule: `e2e/fixtures/mock-loader.js` and `tests/helpers/fake-loader.ts` may only
reproduce behaviour recorded in docs/RESEARCH.md. Never add behaviour to a mock that the real
loader has not been shown to have.

## Working conventions

- Branch from `main`. Do not commit or push unless asked.
- Before changing anything public, reread the loader section above.
- When the owner says a behaviour exists that the loader file does not show, ask for the new
  loader rather than coding to the description.
