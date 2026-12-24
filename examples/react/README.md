# React example

Vite + React 19 + TypeScript. The `useHelpCenter` hook in `src/useHelpCenter.ts` renders one
tree into a container, re-renders when the options change, and destroys on unmount. It also
survives React Strict Mode's double effect by destroying the instance in cleanup.

```sh
# from the repository root
npm install && npm run build
node e2e/server.mjs &          # mock CRM on :4174

cd examples/react
npm install
cp .env.example .env           # or set VITE_HELP_CENTER_LOADER_URL to your CRM loader
npm run dev
```

The example depends on `@actimo360/web-sdk` through `file:../..`, so it uses the repository's
build. In your own app install the published package instead.
