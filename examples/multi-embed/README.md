# Playground: several embeds on one page

One HTML file, no build step beyond `npm run build` for the SDK itself. It renders any number of
embeds through the SDK at the same time. Rows that share a `tenantSlug` and `portalId` are
rendered through one `client.portal()` handle, so the portal's user and token apply to every tree
of that portal, while each tree is its own loader instance with its own state, events,
**Reload** and **Destroy**. Each portal section has **Destroy portal**; **Destroy all** calls
`client.destroyAll()`.

```sh
npm run build
node e2e/server.mjs
# open http://localhost:4173/examples/multi-embed/index.html   (mock CRM, any origin allowed)
```

Against a real CRM the page must be served from an origin the CRM allows in `frame-ancestors`.
The **CRM** panel shows whether the current origin is known to be allowed.

| CRM                                     | Serve with                                         | Open                                                    |
| --------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| Production `https://dash.actimo360.com` | `HOST_PORT=8765 CRM_PORT=4177 node e2e/server.mjs` | `http://localhost:8765/examples/multi-embed/index.html` |
| Development `http://10.70.58.3:30006`   | `HOST_PORT=5173 CRM_PORT=4176 node e2e/server.mjs` | `http://localhost:5173/examples/multi-embed/index.html` |

## Panels

- **CRM**: the loader URL, with **Production** and **Mock CRM** presets.
- **Session**: a **Signed in** switch, the access token (a leading `Bearer ` is stripped; a JWT
  shows its expiry countdown), the user JSON, and the mount height. When signed in, every
  portal gets `user`, `token` and an `onRefreshToken` that answers with whatever is in the token
  field at that moment, so you can paste a fresh token and watch the embed's refresh succeed.
- **Embeds**: one row per tree with label, `tenantSlug`, `portalId`, `treeId`, optional comma
  separated `filterTags` and `categoryTags`, and an on/off switch. Rows can be added,
  duplicated, removed, imported from or copied as JSON. The defaults are the two production
  portals of the `foodi-express-ltd` tenant.

Each tree card shows the state badge, the loader instance id, the `visibility` the loader put
in the iframe URL, the time to ready, and a log of every SDK event for that instance only.

## Where things are stored

- Rows and the mount height: `localStorage` (ids are not secrets).
- Loader URL, token, user JSON and the signed-in switch: this tab's `sessionStorage` only.
  They can also be supplied through the URL fragment, which browsers never send to a server
  and which the page removes from the address bar immediately:

```
index.html#loaderUrl=<url>&token=<jwt>&user=<url-encoded JSON>
```

Giving a token or user through the fragment switches **Signed in** on. Nothing from the token is
ever logged; the SDK itself never logs credential values either.

## Reading the result

- `ready` with `visibility=public`: public tree, no credentials involved.
- `ready` with `visibility=authenticated` and a `credential token resolved` line: the token
  reached the embed. What the embed does with it (customer verification, article access) is
  answered by the CRM inside the iframe and is visible only in the browser's network panel. The
  CRM validates `phone` as E.164 (`+8801XXXXXXXXX`) and answers `404 Customer not found` when
  the customer does not exist in that portal.
- `timed-out`: the CRM does not allow this origin, the loader URL is wrong, or the mount has no
  height. The `[Actimo360]` console lines and the network panel say which.
- `LOADER_CONFLICT`: the loader URL was changed after a loader was already on the page. Reload
  the page; one loader per page is a loader rule.

Nothing in this folder is published with the package.
