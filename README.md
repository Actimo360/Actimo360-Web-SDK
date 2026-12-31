# @actimo360/web-sdk

Shows the Actimo360 Help Center inside any web page. The Kotlin (Android) and Swift (iOS) SDKs
use the same function names and follow the same rules.

- Zero runtime dependencies. ESM and CommonJS builds with full TypeScript types.
- No script tag to add. The SDK creates the iframe and talks to the Help Center page itself.
- Change the user, the tokens and the tags at any time, also while it is on the screen.
- Safe to import in server-rendered code. Nothing touches the page until it is shown.
- Never logs a token.

Contents: [Install](#install) · [Usage](#usage) · [Functions](#functions) ·
[The server](#the-server) · [The user and tokens](#the-user-and-tokens) ·
[The two kinds of tags](#the-two-kinds-of-tags) ·
[More than one Help Center](#more-than-one-help-center) ·
[Changing things while it is on the screen](#changing-things-while-it-is-on-the-screen) ·
[Events and errors](#events-and-errors) · [Frameworks](#frameworks) ·
[Content Security Policy](#content-security-policy) · [Troubleshooting](#troubleshooting) ·
[Example app](#example-app) · [Development](#development)

## Install

```sh
npm install @actimo360/web-sdk
```

Get three ids from your Actimo360 administrator: `tenantSlug`, `portalId` and `treeId`. Your
website must also be in the portal's list of allowed websites. No server address is needed.

### Without a build step (CDN)

Every published version is also on the npm CDNs. Replace `VERSION` with the exact version you
want, for example the newest one on the npm page. An address without a version changes under
you on every release.

A plain script tag defines one global, `Actimo360SDK`, with the same exports as the package:

```html
<div id="help-center-portal"></div>
<script src="https://cdn.jsdelivr.net/npm/@actimo360/web-sdk@VERSION/dist/index.iife.js"></script>
<script>
  const { Actimo360 } = Actimo360SDK;

  new Actimo360()
    .helpCenter({ tenantSlug: 'your-company', portalId: 'your-portal-id', treeId: 'your-tree-id' })
    .mount('#help-center-portal')
    .render();
</script>
```

Or import the ES module, which defines no global:

```html
<script type="module">
  import { Actimo360 } from 'https://cdn.jsdelivr.net/npm/@actimo360/web-sdk@VERSION/dist/index.js';
</script>
```

`unpkg.com/@actimo360/web-sdk@VERSION/dist/index.iife.js` serves the same file. You can also
copy `dist/index.iife.js` to your own server. If your page has a Content Security Policy, its
`script-src` must allow the address the file comes from.

## Usage

### Create the Help Center

Do this once, in its own file. Your app gives the three ids. The SDK knows the Actimo360
servers itself (see [The server](#the-server)).

```ts
// help-center.ts
import { Actimo360 } from '@actimo360/web-sdk';

const actimo360 = new Actimo360();

export const helpCenter = actimo360.helpCenter({
  tenantSlug: 'your-company',
  portalId: 'your-portal-id',
  treeId: 'your-tree-id'
});
```

To use a different server for each build, see [The server](#the-server).

### Show it on the page

Give it a place with a height. The Help Center fills it.

```html
<div id="help-center-portal" style="height: 600px"></div>
```

```ts
import { helpCenter } from './help-center';

helpCenter.mount('#help-center-portal').render();
```

That is all a guest needs. Everything below is optional.

### Say who the customer is

`auth` is your app's own login code.

```ts
// after login
helpCenter
  .user({ externalId: 'customer-123', name: 'Alex', email: 'alex@example.com' })
  .token(() => auth.getAccessToken())
  .onRefreshToken(() => auth.refresh()); // called when the token stops working

// after logout
helpCenter.user(null).token(null).refreshToken(null).onRefreshToken(null);
```

### Add tags

```ts
helpCenter.addCategoryTags('vip', 'web-portal'); // added to the customer's new tickets
helpCenter.addFilterTags('billing'); // show the billing topics
```

### Fill in ticket fields in advance

The names are the field names of your own ticket form.

```ts
helpCenter.formInitializers({ orderId: 'ORD-1001' });
```

### Know when it opens or fails

```ts
helpCenter
  .on('ready', () => console.log('Help Center opened'))
  .on('error', (error) => console.error(error.code, error.message, error.hint));
```

### If it never opens

The SDK sets no time limit for the page. A wrong id, the wrong `env` or a website that is not
in the portal's list of allowed websites leaves the place empty: `ready` never fires and no
error arrives, because a browser tells nobody why an iframe stayed empty. Your app decides how
long to wait and what to show:

```ts
const timer = setTimeout(() => showFallback(), 15_000);

helpCenter.on('ready', () => {
  clearTimeout(timer);
  hideFallback(); // the page is accepted whenever it opens, also after your limit
});
```

### Hide it or remove it

```ts
helpCenter.unmount(); // hides it and remembers the settings
helpCenter.render(); // shows it again

helpCenter.destroy(); // removes it and forgets everything
```

### All in one chain

Each function returns the same Help Center, so the calls can be chained. They can also be
called alone, later, from another place.

```ts
const helpCenter = actimo360
  .helpCenter({ tenantSlug, portalId, treeId })
  .user({ email: 'alex@example.com' })
  .token(() => auth.getAccessToken())
  .onRefreshToken(() => auth.refresh())
  .addCategoryTags('vip')
  .mount('#help-center-portal')
  .render();
```

For React and Next.js, see [Frameworks](#frameworks).

## Functions

`new Actimo360()` creates the SDK. `actimo360.helpCenter(ids)` gives a Help Center. All
other functions are on the Help Center.

| Function                  | What it does                                                    | If called again                        |
| ------------------------- | --------------------------------------------------------------- | -------------------------------------- |
| `helpCenter(ids)`         | Gives the Help Center for `tenantSlug`, `portalId` and `treeId` | The same ids give the same Help Center |
| `user(details)`           | Says who the customer is. `null` means logged out               | Replaces the user                      |
| `addCategoryTags(...)`    | Adds one or more tags to the tickets the customer creates       | Adds more; the same tag is kept once   |
| `removeCategoryTags(...)` | Removes one or more of those tags                               | Does nothing if the tag is not there   |
| `addFilterTags(...)`      | Adds one or more tags that choose which topics are shown        | Adds more; the same tag is kept once   |
| `removeFilterTags(...)`   | Removes one or more of those tags                               | Does nothing if the tag is not there   |
| `token(...)`              | The token: text, or a function that gets it. `null` removes it  | Replaces it                            |
| `refreshToken(...)`       | The second token: text, or a function. `null` removes it        | Replaces it                            |
| `onRefreshToken(...)`     | The function that gets a new token. `null` removes it           | Replaces it                            |
| `formInitializers(...)`   | Fills in ticket fields in advance. `null` clears them           | Replaces them                          |
| `mount(place)`            | Says where to show it: a CSS selector or an element             | Moves it                               |
| `render()`                | Says "show it"                                                  | Does nothing if it is already shown    |
| `unmount()`               | Takes it off the screen but remembers the settings              | Does nothing                           |
| `destroy()`               | Takes it off the screen and forgets everything                  | Does nothing                           |
| `on(event, listener)`     | Tells the app about `ready`, `error` or `destroy`               | Adds another listener                  |
| `off(event, listener)`    | Removes a listener                                              | Does nothing                           |

Every function except `destroy()` returns the Help Center. `helpCenter.state` is `'idle'`
(not on the screen), `'loading'`, `'ready'` or `'destroyed'`.

Four rules:

- **The three ids are required.** Without them, `helpCenter()` throws a clear error.
- **The same ids give the same Help Center.** Another file, or a page that opens twice,
  continues with the existing one and its settings.
- **A new user fully replaces the old one.** Nothing is combined, so one customer's email can
  never end up next to another customer's phone number.
- **`mount()` and `render()` can come in either order.** The Help Center appears once both
  have been called.

After `destroy()`, every function except `destroy()` and `off()` throws `INSTANCE_DESTROYED`.
Ask `actimo360.helpCenter(ids)` for a new one.

## The server

Both Actimo360 servers are built into the SDK. Your app chooses one with `env` and never types
an address:

```ts
new Actimo360(); // prod, the live server
new Actimo360({ env: 'dev' }); // the test server
```

| Option  | Required | What it is for                                                        |
| ------- | -------- | --------------------------------------------------------------------- |
| `env`   | No       | `'prod'` (the default) is the live server, `'dev'` is the test server |
| `debug` | No       | Logs what the SDK does to `console.debug`. Tokens are never logged    |

| `env`  | Address                      |
| ------ | ---------------------------- |
| `prod` | `https://dash.actimo360.com` |
| `dev`  | `https://d-dash.actbee.xyz`  |

- `prod` is used when nothing is chosen, so nobody can release an app on the test server by
  forgetting a setting.
- Any other value throws `INVALID_CONFIG`.
- The ids belong to one server. A `portalId` from `dev` does not exist on `prod`.
- Your website must be in the portal's list of allowed websites on the server you choose.

## The user and tokens

```ts
helpCenter
  .user({ email, phone, name, externalId, metadata })
  .token(() => auth.getAccessToken())
  .onRefreshToken(() => auth.refresh());
```

| Field        | What it is                                 |
| ------------ | ------------------------------------------ |
| `email`      | Text                                       |
| `phone`      | Text, in international form (`+8801...`)   |
| `name`       | Text                                       |
| `externalId` | The customer's id in your own system. Text |
| `metadata`   | An object with anything extra              |

- A token alone does nothing. The server only checks the customer when the user has an
  `email`, `phone` or `externalId`.
- Every value is checked when you call `user()`. A wrong type, such as a number for
  `externalId`, throws `INVALID_OPTIONS` with the name of the field.
- `token()` and `refreshToken()` take text or a function. A function may be async, and it is
  asked again each time the SDK tells the page who the customer is.
- **A token given as text belongs to the user it was given for.** When the user changes or
  logs out, the SDK forgets it. Give the new token after the new user, or use a function.
- If the user changes while the old user's token is still loading or being renewed, that token
  is thrown away.
- When the server says the token stopped working, the page asks for a new one and the SDK
  calls `onRefreshToken`. If that function fails or returns nothing, the page is told that no token came, and you get
  an `error` event.
- **The SDK sets no time limit for a token function.** Until `token()` answers, the page shows
  the visitor as a guest and receives no user or tags. Until `onRefreshToken` answers, the
  page keeps waiting. A function that may hang needs its own limit: make it reject, or return
  nothing, when it takes too long.

When a `user` is given, topics for logged-in customers appear. This is not a protection:
anyone can ask for that view, so those topics must not contain secrets.

## The two kinds of tags

Each kind has its own add and remove functions. Any place in the app can add or remove its own
tags without knowing the others:

```ts
helpCenter.addCategoryTags('vip'); // vip
helpCenter.addCategoryTags('web-portal', 'mobile'); // vip, web-portal, mobile
helpCenter.removeCategoryTags('mobile'); // vip, web-portal
```

- **Category tags** are added to the tickets the customer creates.
- **Filter tags** choose which topics are shown. They only work when **Filter nodes by tags**
  is turned on in the tree's Layout settings. It is off by default.

Changing the user does not change the tags. If a tag belongs to one customer, such as `vip`,
remove it when the user changes.

## More than one Help Center

Different ids give separate Help Centers, so a page can show several trees at once:

```ts
const faq = actimo360
  .helpCenter({ tenantSlug, portalId, treeId: faqTreeId })
  .mount('#faq')
  .render();
const orders = actimo360
  .helpCenter({ tenantSlug, portalId, treeId: ordersTreeId })
  .mount('#orders')
  .render();

orders.addCategoryTags('from-orders'); // changes only that one
```

The same tree cannot be shown twice on one page: the same ids always give the same Help Center.

Each Help Center has its own user, tags, tokens and place on the screen. Nothing given to one
is sent to another.

One thing is outside the SDK: the Help Center page remembers a **guest** who created a ticket,
per portal, until the browser tab closes. Two Help Centers of the same portal in one tab
therefore see the same guest.

## Changing things while it is on the screen

| Change                             | Does the page reload?                            |
| ---------------------------------- | ------------------------------------------------ |
| One user replaced by another       | No, sent as a message                            |
| Tokens, category tags, form values | No, sent as a message                            |
| Filter tags                        | **Yes**, they are part of the page's address     |
| Guest logs in, or a user logs out  | **Yes**, this is part of the page's address      |
| `mount()` with a new place         | **Yes**, the page is made again in the new place |

A reload loses anything half-written, such as an unfinished ticket. Calls made together cause
one message or one reload. Adding a tag that is already there causes none.

## Events and errors

```ts
helpCenter
  .on('ready', ({ readyAfterMs }) => hideSpinner())
  .on('error', (error) => report(error.code, error.message, error.hint))
  .on('destroy', () => forgetIt());
```

`ready` fires each time the page opens, also after a reload. `destroy` fires once, when
`destroy()` is called; all listeners are removed afterwards. If nothing listens for `error`,
failures are written to `console.error`.

Mistakes in your code throw at once. Problems that happen later arrive as an `error` event.
Both are a `HelpCenterError` with a `code`, a `message` and often a `hint`. Check the `code`;
messages may change.

| Code                 | How it arrives | When                                                                                  |
| -------------------- | -------------- | ------------------------------------------------------------------------------------- |
| `INVALID_CONFIG`     | Thrown         | A wrong option of `new Actimo360()`, such as an `env` that is not `'prod'` or `'dev'` |
| `INVALID_OPTIONS`    | Thrown         | A missing id, or a wrong value given to any function                                  |
| `MOUNT_NOT_FOUND`    | Thrown         | The selector matches no element. Call `render()` again when it exists                 |
| `SSR_UNAVAILABLE`    | Thrown         | The Help Center was shown on a server, without a browser                              |
| `INSTANCE_DESTROYED` | Thrown         | A function was called after `destroy()`                                               |
| `CREDENTIAL_FAILED`  | `error` event  | A token function failed, or the token stopped working with no way to renew it         |

```ts
import { isHelpCenterError } from '@actimo360/web-sdk';

try {
  helpCenter.render();
} catch (error) {
  if (isHelpCenterError(error, 'MOUNT_NOT_FOUND')) retryLater();
  else throw error;
}
```

## Frameworks

### React

```tsx
import { useEffect, useRef } from 'react';
import { Actimo360 } from '@actimo360/web-sdk';

const actimo360 = new Actimo360();

export function HelpCenter({ user }: { user: { email: string } | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const helpCenter = actimo360.helpCenter({ tenantSlug, portalId, treeId });

  // Before the effect that shows it, so the page does not first load for a guest.
  useEffect(() => {
    helpCenter.user(user);
  }, [helpCenter, user]);

  useEffect(() => {
    if (!ref.current) return;
    helpCenter.mount(ref.current).render();
    return () => {
      helpCenter.unmount();
    };
  }, [helpCenter]);

  return <div ref={ref} style={{ height: 600 }} />;
}
```

The same ids always give the same Help Center, so calling `helpCenter()` on every render is
cheap, and React Strict Mode's double effect continues with the existing one. A full hook, and a
demo app around it, is in [Actimo360-Web-SDK-Example-React](https://github.com/Actimo360/Actimo360-Web-SDK-Example-React).

### Next.js and other SSR frameworks

```tsx
// app/help/HelpCenter.tsx
'use client';

import { useEffect, useRef } from 'react';
import { Actimo360 } from '@actimo360/web-sdk';

const actimo360 = new Actimo360();

export function HelpCenter() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const helpCenter = actimo360.helpCenter({ tenantSlug, portalId, treeId });
    helpCenter.mount(ref.current).render();
    return () => {
      helpCenter.unmount();
    };
  }, []);

  return <div ref={ref} style={{ height: 600 }} />;
}
```

`new Actimo360()`, `helpCenter()` and every setting are safe on the server. Only showing the
Help Center needs a browser, so call `mount()` and `render()` in an effect or another
client-only place. On a server, `helpCenter()` gives a new object on every call, so the
settings of one request never reach another. `isHelpCenterSupported()` says whether the code is
running in a browser.

### Pages that already use the loader snippet

The SDK does not use `loader.js` and does not touch `window.HelpCenter`. A page that already
shows a Help Center with `HelpCenter('render', ...)` keeps working, and both can be on one
page.

## Content Security Policy

If your site sets a Content Security Policy, allow the Help Center server in `frame-src`. That
is all: the SDK loads no script and makes no network request of its own.

```
Content-Security-Policy: frame-src https://dash.actimo360.com;
```

An app that uses `env: 'dev'` allows the test server instead:

```
Content-Security-Policy: frame-src https://d-dash.actbee.xyz;
```

## Troubleshooting

| What you see                                      | Likely cause                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| An empty place, and `ready` never fires           | Your website is not in the portal's list of allowed websites, an id is wrong, or the ids belong to the other `env` |
| Only a thin strip, or nothing, with `ready`       | The place has no height. Give it one                                                                               |
| Topics show, but the customer is a guest          | No `user` was given, or the user has no `email`, `phone` or `externalId`                                           |
| The customer is not found                         | The `phone` is not in international form, or the customer does not exist in this portal                            |
| Filter tags change nothing                        | **Filter nodes by tags** is off in the tree's Layout settings                                                      |
| `ready` never fires for a popup that is closed    | The browser loads the page only when its place is near the visible screen. Call `render()` when the popup opens    |
| The token disappeared after `user()`              | A token given as text is forgotten when the user changes. Give it again, or use a function                         |
| It works on one server but not another            | The ids belong to one server                                                                                       |
| An `http` Help Center on an `https` page is blank | Browsers block it. Real websites must use `https`                                                                  |

## Browser support

Current versions of Chrome, Edge, Firefox and Safari. The build targets ES2020.

## Example app

A React app that exercises every part of this package lives in its own repository, where it
installs `@actimo360/web-sdk` the way a customer does:
[Actimo360-Web-SDK-Example-React](https://github.com/Actimo360/Actimo360-Web-SDK-Example-React).

Fill in the server, ids, customer and tags on the left; one or more Help Centers render on the
right, with their state, the events they report, and the SDK calls that match the form.

## Versioning

Semantic versioning, managed with changesets. See [CHANGELOG.md](CHANGELOG.md).

The SDK follows the Help Center page's message contract: `HC_EMBED_READY`, `HC_SET_CONTEXT`,
`HC_TOKEN_REFRESH_REQUEST`, `HC_TOKEN_REFRESH_RESPONSE` and `HC_TOKEN_REFRESH_FAILED`. This
release was checked against the page served on 2026-12-28.

## Development

```sh
npm install
npm run check        # typecheck, lint, format check, unit tests, package checks
npm run test:e2e     # browser tests against the mock server in e2e/
npm run changeset    # describe a change for the changelog
```

New to the project? Read [docs/SDK_GUIDE.md](docs/SDK_GUIDE.md). It explains everything: the rules,
the code, the messages, the tests and how to release.

## License

GPL-3.0-only. See [LICENSE](LICENSE).
