#!/usr/bin/env bash
# Packs the SDK and installs the tarball into fresh Vite (vanilla-ts) and Next.js (app router)
# apps, then builds both. The Next.js build prerenders a server component that imports
# createHelpCenter at module scope, which proves the package is SSR-safe in a real framework.
# Requires network access. Usage: scripts/integration-apps.sh [workdir]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-$(mktemp -d)}"
mkdir -p "$WORK"
echo "integration workdir: $WORK"

cd "$ROOT"
npm run -s build
TARBALL="$WORK/$(npm pack --pack-destination "$WORK" 2>/dev/null | tail -1)"
echo "tarball: $TARBALL"

# ---------- Vite ----------
VITE="$WORK/vite-app"
if [ ! -d "$VITE" ]; then
	cd "$WORK"
	npm create vite@latest "$(basename "$VITE")" -- --template vanilla-ts >/dev/null
	cd "$VITE"
	npm install --no-audit --no-fund >/dev/null
fi
cd "$VITE"
npm install --no-audit --no-fund "$TARBALL" >/dev/null
cat > src/main.ts <<'TS'
import { createHelpCenter, HelpCenterError, type HelpCenterInstance } from '@actimo360/web-sdk';

const helpCenter = createHelpCenter({ loaderUrl: import.meta.env.VITE_HELP_CENTER_LOADER_URL ?? 'https://crm.example.test/loader.js' });
const mount = document.querySelector<HTMLDivElement>('#app');
if (mount) {
	mount.style.height = '400px';
	helpCenter
		.render({ tenantSlug: 'acme', portalId: 'support', treeId: 'faq', mount })
		.then((instance: HelpCenterInstance) => instance.waitForReady())
		.catch((err: unknown) => {
			if (err instanceof HelpCenterError) console.error(err.code, err.hint);
		});
}
TS
npx tsc --noEmit -p tsconfig.json
npm run -s build
test -f dist/index.html
grep -q "hc-loader-script" dist/assets/*.js
echo "vite: typecheck and build OK"

# ---------- Next.js ----------
NEXT="$WORK/next-app"
if [ ! -d "$NEXT" ]; then
	cd "$WORK"
	npx --yes create-next-app@latest "$(basename "$NEXT")" --ts --app --no-eslint --no-tailwind --no-src-dir --import-alias "@/*" --use-npm --yes >/dev/null
fi
cd "$NEXT"
npm install --no-audit --no-fund "$TARBALL" >/dev/null
mkdir -p lib app/help
cat > lib/help-center.ts <<'TS'
// Imported by a server component: must not touch window at module scope.
import { createHelpCenter } from '@actimo360/web-sdk';
export const helpCenter = createHelpCenter({ loaderUrl: process.env.NEXT_PUBLIC_HELP_CENTER_LOADER_URL ?? 'https://crm.example.test/loader.js' });
TS
cat > app/help/HelpCenter.tsx <<'TSX'
'use client';
import { useEffect, useRef } from 'react';
import type { HelpCenterInstance } from '@actimo360/web-sdk';
import { helpCenter } from '@/lib/help-center';

export function HelpCenter({ treeId }: { treeId: string }) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!ref.current) return;
		let instance: HelpCenterInstance | undefined;
		helpCenter
			.render({ tenantSlug: 'acme', portalId: 'support', treeId, mount: ref.current })
			.then((i) => { instance = i; })
			.catch(() => undefined);
		return () => instance?.destroy();
	}, [treeId]);
	return <div ref={ref} style={{ height: 400 }} />;
}
TSX
cat > app/help/page.tsx <<'TSX'
import { helpCenter } from '@/lib/help-center';
import { isHelpCenterSupported } from '@actimo360/web-sdk';
import { HelpCenter } from './HelpCenter';

// Server component: evaluates the SDK on the server during prerender.
export default function Page() {
	return (
		<main>
			<p data-testid="ssr">{`server state: ${helpCenter.state}; supported on server: ${String(isHelpCenterSupported())}`}</p>
			<HelpCenter treeId="faq" />
		</main>
	);
}
TSX
npx tsc --noEmit -p tsconfig.json
npm run -s build
grep -q "server state: idle; supported on server: false" .next/server/app/help.html
echo "next: typecheck, build and SSR prerender OK"
echo "integration: all apps built from $TARBALL"
echo "INTEGRATION_OK"
