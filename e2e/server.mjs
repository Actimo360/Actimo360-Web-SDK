// Two-origin static server for the Playwright suite. The host page is served from HOST_PORT and
// the mock CRM (loader, embed page, beacon endpoint) from CRM_PORT, so origin checks are real.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixtures = join(root, 'e2e', 'fixtures');
export const HOST_PORT = Number(process.env.HOST_PORT ?? 4173);
export const CRM_PORT = Number(process.env.CRM_PORT ?? 4174);

const types = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.mjs': 'text/javascript',
	'.map': 'application/json',
	'.json': 'application/json'
};
const beacons = [];

async function sendFile(res, path) {
	try {
		const body = await readFile(path);
		res.writeHead(200, {
			'content-type': types[extname(path)] ?? 'application/octet-stream',
			'cache-control': 'no-store'
		});
		res.end(body);
	} catch {
		res.writeHead(404);
		res.end('not found');
	}
}

const host = createServer((req, res) => {
	const url = new URL(req.url ?? '/', `http://localhost:${HOST_PORT}`);
	const safe = normalize(url.pathname).replace(/^(\.\.[/\\])+/, '');
	if (safe === '/' || safe === '/host.html') return sendFile(res, join(fixtures, 'host.html'));
	return sendFile(res, join(root, safe));
});

const crm = createServer((req, res) => {
	const url = new URL(req.url ?? '/', `http://localhost:${CRM_PORT}`);
	if (url.pathname === '/sdk/loader.js') return sendFile(res, join(fixtures, 'mock-loader.js'));
	if (url.pathname === '/sdk/broken.js') {
		res.writeHead(200, { 'content-type': 'text/javascript' });
		return res.end('// loads fine but installs nothing\n');
	}
	if (url.pathname === '/sdk/log') {
		beacons.push(JSON.parse(url.searchParams.get('d') ?? '{}'));
		res.writeHead(204);
		return res.end();
	}
	if (url.pathname === '/__beacons') {
		res.writeHead(200, { 'content-type': 'application/json' });
		return res.end(JSON.stringify(beacons.splice(0)));
	}
	if (url.pathname.startsWith('/embed/')) return sendFile(res, join(fixtures, 'embed.html'));
	res.writeHead(404);
	res.end('not found');
});

host.listen(HOST_PORT, () => console.log(`host  http://localhost:${HOST_PORT}`));
crm.listen(CRM_PORT, () => console.log(`crm   http://localhost:${CRM_PORT}`));
