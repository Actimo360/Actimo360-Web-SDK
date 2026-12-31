# Actimo360 Web SDK

A TypeScript npm package that shows the Actimo360 Help Center in a web page. It creates the
iframe and exchanges the messages with the Help Center page itself. It does not use the CRM's
`loader.js`.

It is one of three SDKs. The Kotlin (Android) and Swift (iOS) SDKs use the same function names
and follow the same rules. docs/SDK_GUIDE.md records those shared rules and what only the web SDK
decides.

Status: the design in docs/SDK_GUIDE.md is implemented in `src/`. Every change to the public API
still needs tests, docs and a changeset.

## Source of truth

- **Function names and rules**: the CRM team's document "Help Center: how it works today, and
  the SDKs we want", as last shared by the owner. A public function name or rule must not
  change here alone, because the mobile SDKs share it. Ask the owner first.
- **Runtime behaviour**: the Help Center page and the CRM's `loader.js`. Neither is stored
  here. docs/SDK_GUIDE.md section 10 records what the page was seen to do. The full
  analysis of the loader is in the git history (docs/RESEARCH.md at commit 085373f).
- Never invent, assume or "fix" page behaviour. If the guide's section 10 does not cover a detail a task
  depends on, read the current page or ask the owner, then update that section and note the
  change in the changeset of whatever SDK change follows.

## Hard rules

1. Strict TypeScript. `strict: true` plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`
   and `noImplicitOverride`. No `any`, no `@ts-ignore`, no non-null assertions in library code.
2. Two server addresses are built in, one for each `env`: `SERVER_ORIGINS` in
   `src/constants.ts`. `prod` (the live server) is used when the app gives no `env`; `dev` is
   the test server (owner's decision, 2026-12-30). There is no `baseUrl`. No other address,
   tenant slug, portal id or tree id may be hardcoded anywhere. Tests use placeholder ids and
   never reach either server: the browser tests answer both addresses with the mock.
3. Minimal runtime dependencies. Target zero. Adding one needs the owner's approval and a
   written reason in the PR.
4. Safe to import under SSR. Nothing at module scope may touch `window`, `document`,
   `navigator` or `location`. Browser access happens only inside functions and is guarded.
   Importing the package in Node must not throw.
5. Every public API change ships with all three: tests, docs and a changeset. A PR missing any
   one of them is not done.
6. Semantic versioning is enforced through changesets. Breaking the public API or the message
   contract is a major. Additive options or methods are a minor. Everything else is a patch.
7. Compatibility: the SDK must follow the page's message contract in docs/SDK_GUIDE.md section
   10, and must not break a host page that already loads `loader.js` by script tag. It never
   touches `window.HelpCenter`. State the supported contract in the README.

## Quality criteria

Every change is judged on these, in this order of weight:

- Documentation: README, typed JSDoc on every export, a changelog from changesets.
- Feature completeness: every function of the shared SDK document exists, with types.
- Testing: unit tests for every public function, message tests with a fake page, and an SSR
  import smoke test.
- Ease of use: one import, sensible defaults, errors that say what to do.
- Safe updates: no silent behaviour change in a minor or patch; deprecate before removing.
- Semantic versioning and compatibility as described in the hard rules.

## What the Help Center page does (summary of docs/SDK_GUIDE.md section 10)

- Its address is `{server}/embed/{tenantSlug}/{portalId}/{treeId}` with the query parameters
  `instanceId`, `tags[]` and `visibility` (`public` or `authenticated`). These can only change
  with a reload.
- It posts `HC_EMBED_READY` to its parent, then accepts `HC_SET_CONTEXT` from the parent at
  any time, any number of times. Each one replaces the whole context.
- `HC_SET_CONTEXT.payload` holds `token`, `refreshToken`, `user` (`email`, `name`, `phone`,
  `externalId`, `metadata`), `categoryTags` and `formInitializers`. The SDK also sends `filterTags`, as the loader
  does; the page was not seen to read it. One value of the wrong type
  makes the page ignore the whole message.
- On a 401 it posts `HC_TOKEN_REFRESH_REQUEST` and waits, with no time limit, for
  `HC_TOKEN_REFRESH_RESPONSE` (`payload.token`) or `HC_TOKEN_REFRESH_FAILED` (`error`
  `RENEWAL_REJECTED` with `detail`, or `NO_REFRESH_HANDLER`).
- Every message carries `instanceId`. The SDK accepts a message only from the server's origin
  and from its own iframe, and sends only to the server's origin.

## Open questions (ask the owner; do not decide alone)

- The shared SDK document has an optional `name` in `helpCenter(ids)` and asks the SDK to stop
  waiting for `onRefreshToken`. The web SDK has neither (owner's decisions, 2026-12-30). Should
  the document or the mobile SDKs follow?
- Was 1.0.0 published to npm? If not, should the first public release be 1.0.0 instead of 2.0.0?
- Should the SDK send the loader's problem reports to `/sdk/log`? It does not today.
- When will `loader.js` be built from this code?

## Repository layout

```
src/                  index.ts (entry), client (the Actimo360 class, list of Help Centers), help-center (settings, iframe, messages), protocol (message names and shapes), config (options of new Actimo360: env, debug), validate, browser (safe window access), errors, constants, types (public types, typed EventEmitter)
tests/                vitest; node env by default, `// @vitest-environment jsdom` per DOM test; helpers/fake-embed.ts plays the Help Center page
e2e/                  Playwright specs; server.mjs serves host (4173) and a mock Help Center server (4174), which the specs answer both built-in addresses with; fixtures/ hold the host pages (module and script tag) and the mock page
scripts/              smoke-node.mjs (dist import without a DOM), integration-apps.sh (tarball into fresh Vite and Next.js)
                      no examples/ here: the one example app is the Actimo360-Web-SDK-Example-React repository
docs/                 SDK_GUIDE.md: the one complete guide (use, rules, code, page behaviour, tests, release)
.changeset/           changesets config and pending changesets
dist/                 build output, git-ignored
```

## Tooling

- Package manager: npm (pnpm is not installed on the dev machine). Node >= 20.
- Build: tsdown, `platform: 'neutral'`, ESM (`dist/index.js`) and CJS (`dist/index.cjs`) with
  `.d.ts` and `.d.cts`. Minified, sourcemaps on. `exports` map covers `import` and `require` with types.
  A second build writes `dist/index.iife.js` for a plain `<script>` tag from a CDN; it defines the
  one global `Actimo360SDK` (web-only name). The `unpkg` and `jsdelivr` fields point at it.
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
Run `npm run check` before calling any task done; run `test:e2e` after touching client,
help-center or config. `tests/error-codes.test.ts` must have one scenario per error code.

Mock page rule: `e2e/fixtures/embed.html` and `tests/helpers/fake-embed.ts` may only reproduce
behaviour recorded in docs/SDK_GUIDE.md section 10. Never add behaviour to a mock that the real
page has not been shown to have.

## Working conventions

- Branch from `main`. Do not commit or push unless asked.
- Doc comments in `src/` follow TSDoc: a one-line summary, then `@remarks`, `@param name - text`,
  `@returns`, `@throws` and fenced `@example` blocks where they add something. Exports that apps
  cannot import carry `@internal`. Use `//` only for the reason behind a line of code.
- Before changing anything public, reread docs/SDK_GUIDE.md sections 6 and 11 and the page section above.
- Public names come from the shared SDK document: the class `Actimo360`, the type `User`, and
  the functions listed in `tests/shared-names.test.ts`. That test fails on a rename.
- When the owner says a behaviour exists that the guide does not show, check the current
  page or ask for its code before coding to the description.
