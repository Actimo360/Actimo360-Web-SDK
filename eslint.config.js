// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
	{
		ignores: [
			'dist/**',
			'coverage/**',
			'node_modules/**',
			'playwright-report/**',
			'test-results/**',
			// Mock loader and embed page: plain browser scripts that imitate the CRM, not SDK code.
			'e2e/fixtures/**',
			// Examples have their own tsconfig and dependencies.
			'examples/**'
		]
	},
	js.configs.recommended,
	...tseslint.configs.strictTypeChecked,
	...tseslint.configs.stylisticTypeChecked,
	{
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname
			}
		}
	},
	{
		files: ['src/**/*.ts'],
		rules: {
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-non-null-assertion': 'error',
			'@typescript-eslint/ban-ts-comment': [
				'error',
				{ 'ts-ignore': true, 'ts-expect-error': 'allow-with-description' }
			],
			'@typescript-eslint/explicit-module-boundary-types': 'error',
			'@typescript-eslint/consistent-type-imports': 'error',
			'no-restricted-globals': [
				'error',
				{
					name: 'window',
					message: 'Access window only inside a function guarded by an environment check.'
				},
				{
					name: 'document',
					message: 'Access document only inside a function guarded by an environment check.'
				},
				{
					name: 'navigator',
					message: 'Access navigator only inside a function guarded by an environment check.'
				},
				{
					name: 'location',
					message: 'Access location only inside a function guarded by an environment check.'
				}
			]
		}
	},
	{
		files: ['tests/**/*.ts', 'e2e/**/*.ts'],
		rules: {
			'@typescript-eslint/no-non-null-assertion': 'off',
			'@typescript-eslint/unbound-method': 'off',
			'@typescript-eslint/no-empty-function': 'off',
			'@typescript-eslint/require-await': 'off',
			// vitest asymmetric matchers (expect.any, expect.stringContaining) are typed as any.
			'@typescript-eslint/no-unsafe-assignment': 'off'
		}
	},
	{
		files: ['**/*.js', '**/*.mjs', '**/*.config.ts'],
		...tseslint.configs.disableTypeChecked
	},
	{
		files: ['**/*.mjs'],
		languageOptions: {
			globals: { console: 'readonly', process: 'readonly', URL: 'readonly' }
		}
	},
	prettier
);
