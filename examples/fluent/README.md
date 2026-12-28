# Fluent style example

One HTML page that renders a Help Center with the chained API:
`initActimo360()`, `getHelpCenter()`, the `with…()` calls, then `render()`.

```sh
npm install && npm run build
node e2e/server.mjs
# open http://localhost:4173/examples/fluent/index.html
```

It uses the repository's mock CRM and placeholder ids. For a real CRM, change the loader URL and
the ids, and serve the page from an origin that CRM allows. Nothing here is published with the
package.
