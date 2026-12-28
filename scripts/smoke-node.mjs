// Imports the built package in plain Node (no window, no document) through both the ESM and
// CommonJS entry points, and checks the SSR contract: import succeeds, createHelpCenter works
// at module scope, browser-only calls reject with SSR_UNAVAILABLE.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

assert.equal(typeof globalThis.window, 'undefined', 'this script must run without a DOM');
assert.equal(typeof globalThis.document, 'undefined', 'this script must run without a DOM');

const require = createRequire(import.meta.url);
const esm = await import('../dist/index.js');
const cjs = require('../dist/index.cjs');

const expected = [
	'HelpCenterError',
	'createHelpCenter',
	'initActimo360',
	'isHelpCenterError',
	'isHelpCenterSupported'
];
for (const mod of [esm, cjs]) {
	assert.deepEqual(
		Object.keys(mod)
			.filter((k) => k !== 'default' && k !== '__esModule')
			.sort(),
		expected
	);
	assert.equal(mod.isHelpCenterSupported(), false);
	const client = mod.createHelpCenter({ loaderUrl: 'https://crm.example.test/loader.js' });
	assert.equal(client.state, 'idle');
	await assert.rejects(client.load(), (e) => e.code === 'SSR_UNAVAILABLE');
	await assert.rejects(
		client.render({ tenantSlug: 't', portalId: 'p', treeId: 'x', mount: '#x' }),
		(e) => e.code === 'SSR_UNAVAILABLE' && e instanceof mod.HelpCenterError
	);
	const portal = client.portal({ tenantSlug: 't', portalId: 'p' });
	assert.equal(portal.portalId, 'p');
	assert.deepEqual(portal.instances, []);
	await assert.rejects(
		portal.render({ treeId: 'x', mount: '#x' }),
		(e) => e.code === 'SSR_UNAVAILABLE'
	);
	await assert.rejects(
		mod
			.initActimo360({ loaderUrl: 'https://crm.example.test/loader.js' })
			.getHelpCenter('t', 'p', 'x')
			.withFilterTags('a')
			.render('#x'),
		(e) => e.code === 'SSR_UNAVAILABLE'
	);
	portal.destroyAll();
	client.destroyAll();
}
assert.equal(typeof globalThis.window, 'undefined', 'the package must not define window');
console.log('smoke-node: ESM and CJS entry points import and behave correctly without a DOM');
