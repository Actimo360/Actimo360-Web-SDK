# Plain HTML example

One page, no build step. It imports the SDK from the repository's `dist/` folder; in your own
site import from `@actimo360/web-sdk` or a CDN copy of `dist/index.js`.

Run it against the mock CRM that ships with the repository:

```sh
npm install && npm run build
node e2e/server.mjs
```

Then open <http://localhost:4173/examples/plain-html/index.html>. The mock loader lives at
`http://localhost:4174/sdk/loader.js`, which is prefilled. Choose the `silent` tree to see the
timeout path, tick "Signed-in" to see the credential events.

To use a real CRM, replace the loader URL with the one your administrator gave you and the
tenant, portal and tree with real identifiers.
