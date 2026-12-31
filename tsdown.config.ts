import { defineConfig } from 'tsdown';

const shared = {
	entry: { index: 'src/index.ts' },
	target: 'es2020',
	minify: true,
	sourcemap: true,
	treeshake: true
} as const;

export default defineConfig([
	// The npm package: ESM and CommonJS with their type files.
	{ ...shared, format: ['esm', 'cjs'], platform: 'neutral', dts: true, clean: true },
	// The CDN file for a plain <script> tag. It defines one global, `Actimo360SDK`.
	{
		...shared,
		format: 'iife',
		platform: 'browser',
		globalName: 'Actimo360SDK',
		dts: false,
		clean: false
	}
]);
