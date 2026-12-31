// Imports the built package in plain Node (no window, no document) through both the ESM and
// CommonJS entry points, and checks the SSR contract: import succeeds, every setting can be
// stored at module scope, and only showing the Help Center throws SSR_UNAVAILABLE.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

assert.equal(typeof globalThis.window, 'undefined', 'this script must run without a DOM');
assert.equal(typeof globalThis.document, 'undefined', 'this script must run without a DOM');

const require = createRequire(import.meta.url);
const esm = await import('../dist/index.js');
const cjs = require('../dist/index.cjs');

const expected = ['Actimo360', 'HelpCenterError', 'isHelpCenterError', 'isHelpCenterSupported'];
const ids = { tenantSlug: 't', portalId: 'p', treeId: 'x' };
for (const mod of [esm, cjs]) {
	assert.deepEqual(
		Object.keys(mod)
			.filter((k) => k !== 'default' && k !== '__esModule')
			.sort(),
		expected
	);
	assert.equal(mod.isHelpCenterSupported(), false);
	const actimo360 = new mod.Actimo360({ env: 'dev' });
	const helpCenter = actimo360
		.helpCenter(ids)
		.user({ email: 'alex@example.com' })
		.addCategoryTags('vip')
		.addFilterTags('billing')
		.token(() => 'abc')
		.onRefreshToken(() => 'def')
		.mount('#x');
	assert.equal(helpCenter.state, 'idle');
	assert.throws(
		() => helpCenter.render(),
		(e) => e.code === 'SSR_UNAVAILABLE' && e instanceof mod.HelpCenterError
	);
	assert.notEqual(actimo360.helpCenter(ids), helpCenter, 'no shared state on a server');
	assert.throws(
		() => actimo360.helpCenter({ tenantSlug: 't' }),
		(e) => mod.isHelpCenterError(e, 'INVALID_OPTIONS')
	);
	helpCenter.destroy();
	assert.equal(helpCenter.state, 'destroyed');
}
assert.equal(typeof globalThis.window, 'undefined', 'the package must not define window');

// The script-tag file for CDNs: it must define the one global, with the same exports, and
// nothing else.
const sandbox = {};
runInNewContext(readFileSync(new URL('../dist/index.iife.js', import.meta.url), 'utf8'), sandbox);
assert.deepEqual(Object.keys(sandbox), ['Actimo360SDK']);
assert.deepEqual(Object.keys(sandbox.Actimo360SDK).sort(), expected);
assert.equal(sandbox.Actimo360SDK.isHelpCenterSupported(), false);

console.log(
	'smoke-node: the ESM, CJS and script-tag files load and behave correctly without a DOM'
);
