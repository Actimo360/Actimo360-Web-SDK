# Actimo360 Web SDK: the complete guide

Everything a developer needs to understand, use, change and release this package. No earlier
knowledge of the project is assumed.

| You want to                      | Read                                                                        |
| -------------------------------- | --------------------------------------------------------------------------- |
| Understand what this is          | [1](#1-what-this-is), [2](#2-words-used-in-this-guide)                      |
| Use the package in an app        | [3](#3-use-it-in-an-app), [4](#4-every-function), [5](#5-errors)            |
| Know the rules it must follow    | [6](#6-the-rules)                                                           |
| Understand the code              | [7](#7-folders-and-files), [8](#8-how-it-works-step-by-step)                |
| Know what is sent to the server  | [9](#9-what-is-sent-to-the-page), [10](#10-how-the-page-behaves)            |
| Know why it was built this way   | [11](#11-why-it-is-built-this-way), [12](#12-security)                      |
| Run, test and change it          | [13](#13-run-it-on-your-computer), [14](#14-tests), [15](#15-make-a-change) |
| Release it                       | [16](#16-versions-and-releases)                                             |
| Replace the old `loader.js` code | [17](#17-moving-from-loaderjs)                                              |
| See what is not finished         | [18](#18-known-limits-and-open-questions)                                   |

## 1. What this is

Actimo360 has a **Help Center**: a web page on its own server with articles, tickets and chat.
Other companies want to show it inside their own websites. This package,
`@actimo360/web-sdk`, does that.

```
 host app  ──── calls ────▶  SDK  ──── creates ────▶  iframe
 (a shop's website)           ▲                       (the Help Center page,
                              │                        on the Actimo360 server)
                              └────── messages ───────────┘
```

The browser does not let the host app and the Help Center page read each other's data. They can
only send each other messages. The SDK does three jobs:

1. **Remembers the settings**: the user, tokens, tags, form values, and where to show it.
2. **Shows and removes the iframe**, and reloads it when its address must change.
3. **Answers the page's messages**: "who is the customer?" and "the token stopped working".

It has no runtime dependencies, makes no network request of its own, and holds no server
address: the app always gives one.

There are three SDKs: this one, Kotlin (Android) and Swift (iOS). They share the same function
names and rules, so **a public name or rule must never change here alone**.

## 2. Words used in this guide

| Word             | Meaning                                                                              |
| ---------------- | ------------------------------------------------------------------------------------ |
| Host app         | The website that installs this package                                               |
| Help Center page | The page inside the iframe. It is part of the CRM, not of this repository            |
| Server, `env`    | The Actimo360 server that serves the Help Center page: `prod` (live) or `dev` (test) |
| `tenantSlug`     | Which company                                                                        |
| `portalId`       | Which portal of that company                                                         |
| `treeId`         | Which set of topics to show                                                          |
| Token            | A secret text that proves the customer is logged in. It works for a limited time     |
| Guest            | A visitor for whom the app gave no user                                              |
| Category tags    | Added to the tickets the customer creates                                            |
| Filter tags      | Choose which topics are shown                                                        |
| Context          | The user, tokens, category tags and form values, sent together in one message        |
| `instanceId`     | A unique name for one page load, carried by every message                            |
| `loader.js`      | The CRM's older script for the same job. This SDK does not use it                    |

## 3. Use it in an app

**Before you start**, get the server address and the three ids from the Actimo360
administrator, and ask them to add your website to the portal's list of allowed websites.
Without that, the browser refuses to show the Help Center.

```sh
npm install @actimo360/web-sdk
```

```html
<div id="help-center-portal" style="height: 600px"></div>
```

```ts
import { Actimo360 } from '@actimo360/web-sdk';

const actimo360 = new Actimo360();

const helpCenter = actimo360
  .helpCenter({ tenantSlug: 'your-company', portalId: '...', treeId: '...' })
  .user({ externalId: 'customer-123', email: 'alex@example.com' })
  .token(() => auth.getAccessToken()) // auth is your app's own login code
  .onRefreshToken(() => auth.refresh())
  .addCategoryTags('vip')
  .on('error', (error) => console.error(error.code, error.hint))
  .mount('#help-center-portal')
  .render();
```

- **The place must have a height.** The iframe fills it.
- Only the three ids, `mount()` and `render()` are required.
- No server address is needed. Both servers are built in: `new Actimo360()` uses the live
  server, `new Actimo360({ env: 'dev' })` the test server.
- Every function can also be called alone, later, while the Help Center is on the screen.

React, Next.js, Content Security Policy and troubleshooting are in the [README](../README.md),
which is also the package's page on npm.

## 4. Every function

### Creating

| Call                                            | What it does                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `new Actimo360({ env?, debug? })`               | Chooses the server: `'prod'` (default) or `'dev'`. `debug: true` logs what the SDK does, never a token |
| `.helpCenter({ tenantSlug, portalId, treeId })` | Gives a Help Center. The same ids give the same one                                                    |

### On a Help Center

| Function                   | What to give                                                           | If called again                      |
| -------------------------- | ---------------------------------------------------------------------- | ------------------------------------ |
| `user(details)`            | `email`, `phone`, `name`, `externalId`, `metadata`. `null`: logged out | Replaces the user                    |
| `token(value)`             | Text, or a function that gets it. `null` removes it                    | Replaces it                          |
| `refreshToken(value)`      | A second token: text or a function. `null` removes it                  | Replaces it                          |
| `onRefreshToken(fn)`       | A function that gets a new token. `null` removes it                    | Replaces it                          |
| `addCategoryTags(...)`     | One or more texts                                                      | Adds more; the same tag is kept once |
| `removeCategoryTags(...)`  | One or more texts                                                      | Does nothing if the tag is not there |
| `addFilterTags(...)`       | One or more texts                                                      | Adds more; the same tag is kept once |
| `removeFilterTags(...)`    | One or more texts                                                      | Does nothing if the tag is not there |
| `formInitializers(values)` | Ticket field names and values. `null` clears them                      | Replaces them                        |
| `mount(place)`             | A CSS selector or an element                                           | Moves it                             |
| `render()`                 | Nothing. Says "show it"                                                | Does nothing if it is already shown  |
| `unmount()`                | Nothing. Hides it and remembers the settings                           | Does nothing                         |
| `destroy()`                | Nothing. Removes it and forgets everything                             | Does nothing                         |
| `on(event, listener)`      | `'ready'`, `'error'` or `'destroy'`                                    | Adds another listener                |
| `off(event, listener)`     | The same listener                                                      | Does nothing                         |

Every function except `destroy()` returns the same Help Center, so calls can be chained.

`helpCenter.state` is `'idle'` (not on the screen), `'loading'`, `'ready'` or `'destroyed'`.
`tenantSlug`, `portalId` and `treeId` can be read too.

`off()`, `state` and the `destroy` event are additions of the web SDK. All other names come
from the shared document.

### Other exports

`HelpCenterError`, `isHelpCenterError(value, code?)`, `isHelpCenterSupported()` (true only in a
browser), and the TypeScript types in [index.ts](../src/index.ts).

## 5. Errors

Every error is a `HelpCenterError` with a `code`, a `message` and often a `hint`. Check the
`code`; messages may change. Mistakes in the caller's code are thrown at once. Problems that
happen later arrive as an `error` event, or in `console.error` when nothing listens.

| Code                 | How it arrives | When                                                                           |
| -------------------- | -------------- | ------------------------------------------------------------------------------ |
| `INVALID_CONFIG`     | Thrown         | `env` is not `'prod'` or `'dev'`, or `debug` is not true or false              |
| `INVALID_OPTIONS`    | Thrown         | A missing id, or a wrong value given to a function                             |
| `MOUNT_NOT_FOUND`    | Thrown         | The selector matches no element. Calling `render()` again retries              |
| `SSR_UNAVAILABLE`    | Thrown         | The Help Center was shown without a browser                                    |
| `INSTANCE_DESTROYED` | Thrown         | A function was called after `destroy()`                                        |
| `CREDENTIAL_FAILED`  | `error` event  | A token function failed, or the token stopped working and could not be renewed |

## 6. The rules

These come from the CRM team's document "Help Center: how it works today, and the SDKs we
want", and all three SDKs follow them. If this guide and that document disagree, that document
wins, except for rules 2 and 9.

1. **The three ids are required.** Without them `helpCenter()` gives a clear error.
2. **The same ids give the same Help Center.** Each Help Center has its own user, tags, tokens
   and place. The shared document also has an optional `name` to show the same tree twice; the
   web SDK has none (owner's decision, 2026-12-30).
3. **A new user fully replaces the old one.** Nothing is combined.
4. **`mount()` and `render()` can come in either order.** It appears once both were called.
5. **The same tag is kept once.** Changing the user does not change the tags.
6. **The package holds two server addresses, one for each `env`.** `prod` is the live server
   and `dev` the test server. `prod` is used when nothing is chosen, so an app cannot be
   released on the test server by forgetting a setting. An app never types an address: there
   is no `baseUrl` (owner's decision, 2026-12-30, when the test server got its domain name).
7. **A token given as text belongs to its user.** It is forgotten when the user changes or logs
   out. A token function is kept and asked again.
8. **A token still loading for the old user is thrown away** when the user changes.
9. **The SDK sets no time limit**, neither for the page to open nor for a token function
   (owner's decision, 2026-12-30). The app sets its own. The shared document asks the SDK to
   stop waiting for an `onRefreshToken` that never finishes; the web SDK does not.
10. **User values are checked before they are sent**, because one wrong type makes the page
    ignore the whole message.
11. **The old `HelpCenter('render', ...)` snippet keeps working.** The SDK never touches
    `window.HelpCenter`.

What happens when something changes while it is on the screen:

| Change                              | Does the page reload?                   |
| ----------------------------------- | --------------------------------------- |
| One user replaced by another        | No, sent as a message                   |
| Tokens, category tags, form values  | No, sent as a message                   |
| Filter tags                         | **Yes**, they are in the page's address |
| A guest logs in, or a user logs out | **Yes**, this is in the page's address  |
| `mount()` with a new place          | **Yes**, the iframe is made again there |

A reload loses anything half-written, such as an unfinished ticket. Calls made together cause
one message or one reload.

## 7. Folders and files

```
src/          the package: this is what gets built and published
tests/        unit tests (vitest, simulated browser)
e2e/          browser tests (Playwright) and a mock Help Center server
scripts/      checks on the built package
docs/         this guide
.changeset/   notes for the next changelog entry
dist/         build output, not in git
```

### `src/`

| File                                    | What it does                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| [index.ts](../src/index.ts)             | The front door. Lists what apps may import                                      |
| [client.ts](../src/client.ts)           | The `Actimo360` class. Keeps the list of Help Centers on the page               |
| [config.ts](../src/config.ts)           | Checks `env` and `debug`, and gives the server address of the `env`             |
| [help-center.ts](../src/help-center.ts) | **The main file.** One Help Center: its settings, iframe, messages and events   |
| [validate.ts](../src/validate.ts)       | Checks everything the app passes in, and copies it                              |
| [protocol.ts](../src/protocol.ts)       | The message names and what each message contains                                |
| [types.ts](../src/types.ts)             | The public TypeScript types, including the typed `EventEmitter` of `on`/`off`   |
| [errors.ts](../src/errors.ts)           | `HelpCenterError` and its codes                                                 |
| [browser.ts](../src/browser.ts)         | Safe access to `window` and `document`, so importing on a server does not crash |
| [constants.ts](../src/constants.ts)     | The log prefix, the two server addresses and the path of the page               |

To read the code for the first time, follow this order: `types.ts`, `client.ts`,
`help-center.ts`, `protocol.ts`. The rest are small helpers.

### Trying it by hand

This repository holds no demo pages. The one example app is a separate repository, so that it
installs the packed package the way a customer does:
[Actimo360-Web-SDK-Example-React](https://github.com/Actimo360/Actimo360-Web-SDK-Example-React).

## 8. How it works, step by step

The name in brackets is the function to look for in the code.

**Showing it**

1. `new Actimo360({ env })` checks the options and picks the server address
   (`resolveServerConfig` in `config.ts`). The two addresses are `SERVER_ORIGINS` in
   `constants.ts`; without `env` it is the live one.
2. `helpCenter(ids)` checks the ids and looks in the page's list. If that Help Center exists it
   is returned, otherwise a new one is made (`client.ts`).
3. `user()`, `token()`, the tag functions and `formInitializers()` check their values and store
   them. Nothing is on the screen yet.
4. Once both `mount()` and `render()` were called, the iframe is created (`show`,
   `createFrame`). No timer runs: the SDK waits for the page as long as it takes.

**Telling the page who the customer is**

5. The page opens and sends `HC_EMBED_READY`. The SDK checks who sent it, and
   fires the `ready` event (`onMessage`).
6. The SDK asks the token functions for their values and waits as long as they take
   (`resolveCredential`, `askForToken`).
7. The SDK sends `HC_SET_CONTEXT` (`sendContext`).

**When the token stops working**

8. The server refuses the token, and the page sends `HC_TOKEN_REFRESH_REQUEST`.
9. The SDK calls `onRefreshToken` and sends `HC_TOKEN_REFRESH_RESPONSE` with the new token, or
   `HC_TOKEN_REFRESH_FAILED` (`answerTokenRefresh`).
10. If the user changes during this, the page is told at once that no token came
    (`cancelRenewal`), and the new user can have a renewal of their own.

**Changing something later**

11. The function stores the new value and notes that the page is out of date
    (`scheduleUpdate`).
12. When the calls made together have finished, the work runs once (`applyUpdate`). If the page's
    address changed, the iframe is made again (`reload`). Otherwise `HC_SET_CONTEXT` is sent
    again.

**How old answers are thrown away.** `contextVersion` goes up on every change. `sendContext`
remembers the number it started with and sends nothing if it is no longer the current one. This
is what stops one customer's token from reaching the next customer.

## 9. What is sent to the page

Some settings are in the page's address, the rest are in a message.

**The address**

```
{server}/embed/{tenantSlug}/{portalId}/{treeId}?instanceId=hc_inst_1767000000000_1&tags[]=billing&visibility=authenticated
```

`tags[]` appears once for each filter tag. `visibility` is `authenticated` when there is a
user, otherwise `public`.

**The messages.** Each also carries `instanceId`.

| Message                     | Who sends it | In plain English                          | Contents                                                           |
| --------------------------- | ------------ | ----------------------------------------- | ------------------------------------------------------------------ |
| `HC_EMBED_READY`            | The page     | "I have opened. Who is the customer?"     | none                                                               |
| `HC_SET_CONTEXT`            | The SDK      | "Here are the customer, tokens and tags." | `payload`, see below                                               |
| `HC_TOKEN_REFRESH_REQUEST`  | The page     | "The token stopped working."              | none                                                               |
| `HC_TOKEN_REFRESH_RESPONSE` | The SDK      | "Here is the new token."                  | `payload: { token }`                                               |
| `HC_TOKEN_REFRESH_FAILED`   | The SDK      | "I could not get a new one."              | `error`: `RENEWAL_REJECTED` with `detail`, or `NO_REFRESH_HANDLER` |

**A full example**

```json
{
  "type": "HC_SET_CONTEXT",
  "instanceId": "hc_inst_1767000000000_1",
  "payload": {
    "token": "<the token>",
    "refreshToken": null,
    "user": { "externalId": "customer-123", "email": "alex@example.com" },
    "filterTags": ["billing"],
    "categoryTags": ["vip"],
    "formInitializers": {}
  }
}
```

`filterTags` is in the message because the loader sends it there too. The page takes the filter
tags from its address (section 10). The loader also adds a `loader` object with diagnostics,
among them the full address of the host page; the SDK does not send it.

## 10. How the page behaves

The Help Center page is not in this repository. This section records what its script was seen to
do on 2026-12-28, and is the only accepted source for the SDK and the mock page. **Never guess
page behaviour.** If something is missing here, read the current page or ask the owner, then
update this section first.

**Start-up**

- The page reads `instanceId` from its own address. Without it, or outside an iframe, it talks
  to nobody and treats the visitor as a guest.
- It posts `HC_EMBED_READY` to its parent, to any origin (`*`).
- It waits 1500 ms for an answer, then continues as a guest. A later `HC_SET_CONTEXT` is still
  applied.

**`HC_SET_CONTEXT`**

- It is accepted from the parent window, with the page's `instanceId` and a valid `payload`. The
  origin of the first accepted message is remembered; later ones must come from there.
- It is accepted at any time, any number of times. Each one replaces the whole context.
- The accepted types are:

  | Field                                       | Type                            |
  | ------------------------------------------- | ------------------------------- |
  | `token`, `refreshToken`                     | Text, `null` or absent          |
  | `user`                                      | An object, `null` or absent     |
  | `user.email`, `name`, `phone`, `externalId` | Text, `null` or absent          |
  | `user.metadata`                             | An object, `null` or absent     |
  | `categoryTags`                              | A list of texts. Default: empty |
  | `formInitializers`                          | An object. Default: empty       |

- **One wrong type makes the page ignore the whole message**, without an error. A number for
  `externalId` is enough.
- The page decides that the customer changed by comparing `externalId`, `email` and `phone`.
  Then it forgets the customer it had created and the guest's intake answers.
- A token alone does nothing. The customer is only checked when the user has an `email`, `phone`
  or `externalId`.

**Token refresh**

- When a request fails with 401, the page posts `HC_TOKEN_REFRESH_REQUEST` and waits, with no
  time limit, for an answer.
- A non-empty `payload.token` replaces the token, and the failed request is tried once more.
  Anything else counts as "no new token".
- One answer settles every request that is waiting.

**Address**

- `visibility` and `tags[]` are only read from the address, so changing them needs a reload.
- The loaders of both servers (the same file on 2026-12-30) also put `filterTags` (a list of
  texts) and a `loader` object with diagnostics in the `payload` of `HC_SET_CONTEXT`. The
  page's check lets unknown fields through. It does not read `filterTags` from the message,
  and it only copies `loader` into its own log entry `host_context`.
- Filter tags only work when **Filter nodes by tags** is on in the tree's Layout settings. It is
  off by default.

**What the page stores in the browser**

- When a guest creates a ticket or fills in the intake form, the page saves the customer's id in
  its own `sessionStorage` under `hc:customer:{portalId}`. It is removed when a signed-in user
  arrives.

## 11. Why it is built this way

| Decision                                         | Reason                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `loader.js`                                   | The loader gives the app no events or errors and cannot change a setting later                                                                                                                                                                                                                             |
| Both servers are built in, chosen with `env`     | Customers configure nothing but the three ids, the default can never be the test server, and nobody can point the SDK, and with it a customer's token, at another address. `baseUrl` existed for a short time before release; it was removed when the test server got a domain name                        |
| No time limits                                   | The owner's decision of 2026-12-30: the app knows how long its visitors should wait and what to show instead. It sets its own timer around `ready`, and its token functions reject when they take too long. This differs from the shared document, which asks the SDK to stop waiting for `onRefreshToken` |
| `on()`/`off()` are a typed `EventEmitter`        | `HelpCenter extends EventEmitter<HelpCenterEvents>`: one map of event names to payloads types every listener                                                                                                                                                                                               |
| One page-wide list of Help Centers               | Another file, or a page that opens twice, continues with the existing one. The list forgets a Help Center through its own `destroy` event                                                                                                                                                                  |
| No `name`                                        | One tree is shown once on a page, as with the loader snippet. The shared document has `name`; the owner removed it from the web SDK on 2026-12-30                                                                                                                                                          |
| That list is not used on a server                | It would be shared between the requests of different people                                                                                                                                                                                                                                                |
| A reload makes a new iframe                      | A new `src` adds a step to the browser's Back button                                                                                                                                                                                                                                                       |
| A new `instanceId` for each load                 | A late message from the previous load is ignored                                                                                                                                                                                                                                                           |
| Updates run in a microtask                       | Several calls in a row cause one message or one reload                                                                                                                                                                                                                                                     |
| Filter tags are compared without their order     | React often removes and adds the same tag together; that must not reload the page                                                                                                                                                                                                                          |
| `metadata` and `formInitializers` are copied     | Changing the app's object later must not change what is sent. A value that cannot be sent fails at once                                                                                                                                                                                                    |
| Refresh requests share one `onRefreshToken` call | One answer settles all of them, and many systems accept a refresh token only once                                                                                                                                                                                                                          |
| A renewed token replaces a token given as text   | Later messages must not carry the token that stopped working                                                                                                                                                                                                                                               |
| Removed mount element is noticed                 | Apps often leave a page without `unmount()`. The next `mount()` or `render()` shows it again                                                                                                                                                                                                               |
| The iframe's attributes                          | Title, `loading="lazy"`, `allow="clipboard-write"` and `!important` styles are the same as the loader's                                                                                                                                                                                                    |
| No problem reports to the server                 | The loader sent them to `/sdk/log` with the full page address. The SDK reports only to the app                                                                                                                                                                                                             |

## 12. Security

- Messages are sent only to the server of the chosen `env`. Both addresses are built in, so
  the customer's token can go nowhere else.
- A message is accepted only when its origin is the server, its sender is this Help Center's own
  iframe, and its `instanceId` is the current one.
- Token values are never written to a log or an error.
- Real websites must use `https`. Browsers block an `http` iframe on an `https` page.
- The portal's list of allowed websites decides where the Help Center may be shown. The server
  enforces it, not the SDK.
- `visibility=authenticated` is **not** protection. Anyone can type it, so topics for logged-in
  customers must not contain secrets.
- With a Content Security Policy, only `frame-src https://dash.actimo360.com` is needed, or
  `frame-src https://d-dash.actbee.xyz` for `env: 'dev'`.

## 13. Run it on your computer

You need Node 20 or newer, and npm.

```sh
npm install
npm run build
npm test                 # unit tests
npm run test:e2e         # browser tests, in three browsers
```

To click through a real Help Center by hand, use the example app above with `env: 'dev'` and
ids of the test server. The website it runs on must be in the portal's list of allowed websites.

`node e2e/server.mjs` starts what the browser tests use: a bare host page on
`http://localhost:4173/host.html`, with `window.sdk` and two empty mounts, and a mock Help
Center page on port 4174. The tests answer the two built-in server addresses with that mock, so
they never reach a real server. Opened by hand, the host page reaches the real servers.

Run `npm run build` again after changing `src/`; the server does not need a restart. Never save a
real id or token in the repository.

### Commands

| Command                    | What it does                                                                   |
| -------------------------- | ------------------------------------------------------------------------------ |
| `npm run check`            | Types, lint, format, unit tests and package checks. Run it before every commit |
| `npm test`                 | Unit tests only                                                                |
| `npm run test:watch`       | Unit tests, again on every save                                                |
| `npm run test:e2e`         | Browser tests in Chromium, Firefox and WebKit                                  |
| `npm run test:integration` | Installs the package in new Vite and Next.js apps. Needs a network             |
| `npm run build`            | Makes `dist/`                                                                  |
| `npm run format`           | Formats all files                                                              |

The first browser test run needs `npx playwright install`.

## 14. Tests

| File                                                  | What it checks                                                     |
| ----------------------------------------------------- | ------------------------------------------------------------------ |
| [client.test.ts](../tests/client.test.ts)             | `env`, the ids, and "same ids give the same Help Center"           |
| [help-center.test.ts](../tests/help-center.test.ts)   | Showing, messages, changes while shown, tokens, moving, destroying |
| [validate.test.ts](../tests/validate.test.ts)         | Every function rejects wrong values with a clear error             |
| [regressions.test.ts](../tests/regressions.test.ts)   | Bugs that were found, so they cannot come back                     |
| [error-codes.test.ts](../tests/error-codes.test.ts)   | One scenario for every error code                                  |
| [shared-names.test.ts](../tests/shared-names.test.ts) | The names match the shared document. Fails on a rename             |
| [ssr.test.ts](../tests/ssr.test.ts)                   | Importing and configuring without a browser                        |
| `browser`, `browser-node`, `errors`                   | The small helpers                                                  |
| [e2e/sdk.spec.ts](../e2e/sdk.spec.ts)                 | The built package in real browsers                                 |

**Unit tests** need no server. [helpers/fake-embed.ts](../tests/helpers/fake-embed.ts) plays the
Help Center page:

```ts
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  frameIn,
  fromPage,
  helpCenter,
  makeMount,
  settle,
  watch
} from './helpers/fake-embed.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup(); // destroys the Help Centers, which live in a page-wide list
  vi.useRealTimers();
});

it('sends the user to the page', async () => {
  const mount = makeMount();
  helpCenter().user({ email: 'alex@example.com' }).mount(mount).render();

  const iframe = frameIn(mount);
  const { sent } = watch(iframe); // record what the SDK sends
  fromPage(iframe, 'HC_EMBED_READY'); // the page says "I have opened"
  await settle(); // let the token functions finish

  expect(sent[0]?.payload).toMatchObject({ user: { email: 'alex@example.com' } });
});
```

**Browser tests** use two ports, so the host page (4173) and the mock Help Center page (4174) are
different websites and the browser's origin checks are real.

The mock page, [embed.html](../e2e/fixtures/embed.html), may only do what
[section 10](#10-how-the-page-behaves) records.

## 15. Make a change

| To change                      | Edit                                                                   | Test in                                  |
| ------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------- |
| An option of `new Actimo360()` | `config.ts`, `types.ts`                                                | `client.test.ts`                         |
| A function of the Help Center  | `types.ts`, `help-center.ts`                                           | `help-center.test.ts`                    |
| What a function accepts        | `validate.ts`                                                          | `validate.test.ts`                       |
| What is sent to the page       | `protocol.ts`, and `sendContext()` or `buildUrl()` in `help-center.ts` | `help-center.test.ts`, `e2e/sdk.spec.ts` |
| A time limit                   | `constants.ts`                                                         | `help-center.test.ts`                    |
| An error code                  | `errors.ts`                                                            | `error-codes.test.ts`                    |
| Something apps can import      | `index.ts`                                                             | `ssr.test.ts`, `scripts/smoke-node.mjs`  |

**Steps**

1. Make a branch from `main`.
2. For a bug, write a test that fails first, then fix it.
3. For a public name or rule, ask the owner first. The Kotlin and Swift SDKs must change too.
4. Update the README and this guide.
5. Run `npm run changeset` and describe the change for people who use the package.
6. Run `npm run check`, and `npm run test:e2e` when behaviour changed.

**Rules for the code**

- No `any`, `@ts-ignore` or `!` in `src/`. TypeScript is in its strictest mode.
- No server address or real id anywhere in the repository.
- Never use `window` or `document` directly in `src/`; go through `browser.ts`. Importing the
  package on a server must not fail. The linter checks this.
- No new runtime dependency without the owner's approval.
- A public change without a test, documentation and a changeset is not finished.

## 16. Versions and releases

| Version part | When                                                                                  |
| ------------ | ------------------------------------------------------------------------------------- |
| Major        | Existing code can break: something removed or renamed, or the page's messages changed |
| Minor        | Something new. Existing code keeps working                                            |
| Patch        | A fix or documentation                                                                |

Before removing something public, keep it working for at least one minor version and say in the
changelog what replaces it.

```sh
npm run version   # turns the notes in .changeset/ into a version number and CHANGELOG.md
npm run release   # runs every check, then publishes to npm
```

Publishing needs an npm account with access to the `@actimo360` organisation. Only `dist/`, the
README, the changelog and the licence are published.

The build writes three files that hold the same code:

| File                 | For                                                           |
| -------------------- | ------------------------------------------------------------- |
| `dist/index.js`      | `import` (bundlers, Node, `<script type="module">`)           |
| `dist/index.cjs`     | `require`                                                     |
| `dist/index.iife.js` | A plain `<script>` tag. It defines one global, `Actimo360SDK` |

There is no separate CDN release. jsDelivr and unpkg serve every file of a published npm
version, so `npm run release` puts all three on the CDNs. The `unpkg` and `jsdelivr` fields of
`package.json` point at `dist/index.iife.js`. `scripts/smoke-node.mjs` checks that the file
defines only that global, and one browser test renders a Help Center from it.

## 17. Moving from `loader.js`

For a website that pastes the CRM's snippet today. Moving is optional: the snippet keeps
working, also on a page that uses the SDK.

| Snippet                                                               | SDK                                                                                      |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| The `<script id="hc-loader-script">` tag and `window.HelpCenter` stub | `new Actimo360()`, or `new Actimo360({ env: 'dev' })` for the test server. No script tag |
| `HelpCenter('render', { tenantSlug, portalId, treeId, mount })`       | `actimo360.helpCenter({ tenantSlug, portalId, treeId }).mount(mount).render()`           |
| `user: { ... }`                                                       | `.user({ ... })`. Fields that are not listed go in `metadata`                            |
| `filterTags: [...]`, `categoryTags: [...]`                            | `.addFilterTags(...)`, `.addCategoryTags(...)`                                           |
| `token`, `refreshToken`, `onRefreshToken`, `formInitializers`         | Functions with the same names                                                            |
| `HelpCenter('destroy', id)`                                           | `.unmount()` to hide it, `.destroy()` to forget it                                       |
| Watching the console                                                  | `.on('error', ...)` and `error.code`                                                     |

What behaves differently:

- Rendering twice into one element added a second iframe. Now the same ids give the same Help
  Center, and `render()` does nothing while it is shown.
- Changing the options object after `render` changed what was sent later. Now call the function
  again.
- A token function that never answers still stops the customer's details from being sent, as
  with the snippet. Give such a function its own time limit.
- In a Content Security Policy, `script-src` and `img-src` entries for the server can go. Only
  `frame-src` is needed.

## 18. Known limits and open questions

**Limits**

- **Two Help Centers of the same portal in one browser tab share a guest.** The page stores the
  guest for each portal, and the SDK cannot reach that storage. Only the CRM team can change it.
- **A page that never opens reports nothing.** A wrong id, the wrong `env` or a website that
  is not allowed leaves the place empty, and `ready` never fires. The app sets its own time
  limit (README, "If it never opens").
- **`ready` waits for a Help Center far below the visible screen**, because the browser loads a
  lazy iframe only when it comes near. Call `render()` when it is about to be seen.

**Open questions**

| Question                                                                                                                                                        | Who decides            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Was 1.0.0 ever published? If not, should the first public version be 1.0.0?                                                                                     | Owner                  |
| The shared document has `name`, and asks the SDK to stop waiting for `onRefreshToken`. The web SDK does neither. Should the document or the mobile SDKs follow? | Owner and mobile teams |
| Should the SDK send problem reports to `/sdk/log`, as the loader does?                                                                                          | Owner                  |
| When will `loader.js` be built from this code, so that there is only one copy?                                                                                  | CRM team               |
| What does the page do with `refreshToken`? It is stored, but no use was seen                                                                                    | CRM team               |
| Should the page keep the guest for each Help Center instead of each portal?                                                                                     | CRM team               |
| Will there be a message for "go up one topic"? The mobile SDKs need it                                                                                          | CRM team               |
