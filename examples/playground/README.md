# Playground

A CodePen-style page for trying the SDK: HTML, CSS and JS editors on the left, a live preview
in a phone or desktop frame on the right, and a console that mirrors the preview's
`console.log`, `warn` and `error` output.

```sh
npm run build
HOST_PORT=5173 CRM_PORT=4176 node e2e/server.mjs
# open http://localhost:5173/examples/playground/index.html
```

The port matters when testing against a real CRM: the embed page only allows the origins listed
in its `frame-ancestors` policy. From any other origin the iframe stays blank and the SDK
reports `READY_TIMEOUT`.

| CRM                                     | Localhost origins it allows (2026-12-24)             | Serve with                                         |
| --------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- |
| Production `https://dash.actimo360.com` | `localhost:8765`                                     | `HOST_PORT=8765 CRM_PORT=4177 node e2e/server.mjs` |
| Development `http://10.70.58.3:30006`   | `localhost:5173`, `localhost:5174`, `localhost:8765` | `HOST_PORT=5173 CRM_PORT=4176 node e2e/server.mjs` |
| Mock (this repo)                        | any                                                  | `node e2e/server.mjs` (port 4173)                  |

- The default code is a host page with a breathing-orb placeholder that renders the Help
  Center through the SDK and hides the orb on `ready`. Edit it freely; the panes are saved in
  `localStorage`. **Reset to default** restores them.
- The preview is a same-origin `srcdoc` iframe, so `import ... from '/dist/index.js'` works and
  the SDK's origin checks behave as on a real page served from this origin.
- **Loader URL**, **Access token** and **User JSON** are exposed to the JS pane as
  `PLAYGROUND.loaderUrl`, `PLAYGROUND.token` and `PLAYGROUND.user`. They are stored in this
  tab's `sessionStorage` only, never in a file. They can also be supplied through the URL
  fragment, which browsers never send to a server:

```
index.html#loaderUrl=<url>&token=<jwt>&user=<url-encoded JSON>
```

## Testing with a real token and user

Test in this order, so each failure points at one thing:

1. **Public.** Clear the token and user fields and press **Run**. The console should show
   `rendered` then `ready`, and the categories should be visible below the header. If only the
   header shows, the mount element has no definite height (see the README troubleshooting
   section); if nothing renders, the CRM does not allow this origin in `frame-ancestors`.
2. **User only.** Paste the user JSON. The embed calls the CRM's `verify-customer` endpoint
   with it. The CRM validates `phone` as E.164 (`+8801XXXXXXXXX`, not `01XXXXXXXXX`) and
   answers `404 Customer not found` when the customer does not exist in the portal yet. Both
   show up as a red `Failed to load resource` line in the browser console, not in the SDK
   console, because the request is made inside the iframe.
3. **Token.** Paste the token last. The SDK passes it to the embed on `ready` and on every
   `refresh-requested`; it is never logged.

The SDK's job ends at `ready`. Anything the embed does after that (customer verification,
article access) is answered by the CRM, and its errors are only visible in the browser's
network panel.

Nothing in this folder is published with the package.
