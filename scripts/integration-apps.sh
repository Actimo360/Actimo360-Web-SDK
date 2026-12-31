#!/usr/bin/env bash
# Packs the SDK and installs the tarball into fresh Vite (vanilla-ts) and Next.js (app router)
# apps, then builds both. The Next.js build prerenders a server component that imports
# the SDK at module scope, which proves the package is SSR-safe in a real framework.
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
import { Actimo360, HelpCenterError, type HelpCenter } from '@actimo360/web-sdk';

const mount = document.querySelector<HTMLDivElement>('#app');
if (mount) {
	mount.style.height = '400px';
	try {
		const helpCenter: HelpCenter = new Actimo360({ env: import.meta.env.DEV ? 'dev' : 'prod' })
			.helpCenter({ tenantSlug: 'acme', portalId: 'support', treeId: 'faq' })
			.user({ email: 'alex@example.com' })
			.addCategoryTags('vip')
			.on('error', (error) => console.error(error.code, error.hint))
			.mount(mount)
			.render();
		console.log(helpCenter.state);
	} catch (err: unknown) {
		if (err instanceof HelpCenterError) console.error(err.code, err.hint);
	}
}
TS
npx tsc --noEmit -p tsconfig.json
npm run -s build
test -f dist/index.html
grep -q "HC_SET_CONTEXT" dist/assets/*.js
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
import { Actimo360 } from '@actimo360/web-sdk';
export const actimo360 = new Actimo360({ env: process.env.NODE_ENV === 'production' ? 'prod' : 'dev' });
export const ids = { tenantSlug: 'acme', portalId: 'support', treeId: 'faq' };
TS
cat > app/help/HelpCenter.tsx <<'TSX'
'use client';
import { useEffect, useRef } from 'react';
import { actimo360, ids } from '@/lib/help-center';

export function HelpCenter() {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!ref.current) return;
		const helpCenter = actimo360.helpCenter(ids).mount(ref.current).render();
		return () => {
			helpCenter.unmount();
		};
	}, []);
	return <div ref={ref} style={{ height: 400 }} />;
}
TSX
cat > app/help/page.tsx <<'TSX'
import { actimo360, ids } from '@/lib/help-center';
import { isHelpCenterSupported } from '@actimo360/web-sdk';
import { HelpCenter } from './HelpCenter';

// Server component: evaluates the SDK on the server during prerender.
export default function Page() {
	const state = actimo360.helpCenter(ids).addCategoryTags('vip').state;
	return (
		<main>
			<p data-testid="ssr">{`server state: ${state}; supported on server: ${String(isHelpCenterSupported())}`}</p>
			<HelpCenter />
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
