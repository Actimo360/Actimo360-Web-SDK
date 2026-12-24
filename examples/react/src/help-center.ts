import { createHelpCenter } from '@actimo360/web-sdk';

// One client per app. Safe at module scope: nothing runs until render().
export const helpCenter = createHelpCenter({
	loaderUrl: import.meta.env.VITE_HELP_CENTER_LOADER_URL ?? 'http://localhost:4174/sdk/loader.js',
	debug: import.meta.env.DEV
});
