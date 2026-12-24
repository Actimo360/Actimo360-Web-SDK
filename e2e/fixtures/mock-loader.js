// Mock of the CRM's loader.js for end-to-end tests. It reproduces only behaviour verified in
// docs/RESEARCH.md: origin from the script tag, the HelpCenter global and pre-load queue,
// render() appending an iframe with an instanceId query parameter, destroy(), the
// HC_EMBED_READY / HC_SET_CONTEXT handshake, the token refresh handshake, and /sdk/log beacons.
// It is not the real loader and must not be shipped.
(function () {
	const scriptTag = document.getElementById('hc-loader-script');
	const CRM_ORIGIN = scriptTag ? new URL(scriptTag.src).origin : window.location.origin;
	const instances = new Map();
	let instanceCounter = 0;
	const READY_TIMEOUT_MS = 15000;

	function report(event, details) {
		try {
			const url = new URL(`${CRM_ORIGIN}/sdk/log`);
			url.searchParams.set('d', JSON.stringify({ event, host: window.location.href, ...details }));
			new Image().src = url.toString();
		} catch {
			/* never break the host */
		}
	}

	const SDK = {
		render(options = {}) {
			const { tenantSlug, portalId, treeId, mount } = options;
			if (!tenantSlug || !portalId || !treeId || !mount) {
				console.error('[HelpCenter] render() missing required options.');
				report('render_missing_options', {});
				return;
			}
			const container = typeof mount === 'string' ? document.querySelector(mount) : mount;
			if (!container) {
				console.error(`[HelpCenter] Mount target "${mount}" not found in DOM.`);
				report('mount_not_found', {});
				return;
			}
			const instanceId = `hc_inst_${Date.now()}_${++instanceCounter}`;
			const iframe = document.createElement('iframe');
			const url = new URL(
				`${CRM_ORIGIN}/embed/${encodeURIComponent(tenantSlug)}/${encodeURIComponent(portalId)}/${encodeURIComponent(treeId)}`
			);
			url.searchParams.set('instanceId', instanceId);
			for (const tag of Array.isArray(options.filterTags) ? options.filterTags : [])
				url.searchParams.append('tags[]', tag);
			url.searchParams.set(
				'visibility',
				options.user && typeof options.user === 'object' ? 'authenticated' : 'public'
			);
			iframe.src = url.toString();
			iframe.title = 'Help Center';
			iframe.style.setProperty('width', '100%', 'important');
			iframe.style.setProperty('height', '100%', 'important');
			iframe.style.setProperty('border', '0', 'important');
			iframe.style.setProperty('display', 'block', 'important');
			const readyTimer = setTimeout(
				() => report('iframe_not_ready', { instanceId }),
				READY_TIMEOUT_MS
			);
			instances.set(instanceId, {
				container,
				iframe,
				config: options,
				isReady: false,
				readyTimer,
				problems: []
			});
			container.appendChild(iframe);
		},
		destroy(instanceId) {
			const instance = instances.get(instanceId);
			if (instance) {
				clearTimeout(instance.readyTimer);
				if (instance.iframe.parentNode) instance.iframe.parentNode.removeChild(instance.iframe);
				instances.delete(instanceId);
			}
		}
	};

	window.addEventListener('message', async function (event) {
		if (event.origin !== CRM_ORIGIN) return;
		const { type, instanceId } = event.data || {};
		if (!instanceId || !instances.has(instanceId)) return;
		const instance = instances.get(instanceId);
		if (event.source !== instance.iframe.contentWindow) return;

		if (type === 'HC_EMBED_READY') {
			instance.isReady = true;
			clearTimeout(instance.readyTimer);
			let resolvedToken = null;
			if (typeof instance.config.token === 'function') {
				try {
					resolvedToken = await instance.config.token();
				} catch (err) {
					instance.problems.push({ step: 'token', error: String(err && err.message) });
				}
			}
			let resolvedRefreshToken = null;
			const refresh = instance.config.refreshToken;
			if (typeof refresh === 'function') {
				try {
					resolvedRefreshToken = await refresh();
				} catch (err) {
					instance.problems.push({ step: 'refreshToken', error: String(err && err.message) });
				}
			} else if (typeof refresh === 'string') resolvedRefreshToken = refresh;
			instance.iframe.contentWindow.postMessage(
				{
					type: 'HC_SET_CONTEXT',
					instanceId,
					payload: {
						token: resolvedToken,
						refreshToken: resolvedRefreshToken,
						user: instance.config.user || null,
						filterTags: instance.config.filterTags || [],
						categoryTags: instance.config.categoryTags || [],
						formInitializers: instance.config.formInitializers || {},
						loader: { problems: instance.problems, tokenProvided: typeof instance.config.token }
					}
				},
				CRM_ORIGIN
			);
		}

		if (type === 'HC_TOKEN_REFRESH_REQUEST') {
			const refreshFn = instance.config.onRefreshToken;
			if (typeof refreshFn === 'function') {
				try {
					const freshToken = await refreshFn();
					instance.iframe.contentWindow.postMessage(
						{ type: 'HC_TOKEN_REFRESH_RESPONSE', instanceId, payload: { token: freshToken } },
						CRM_ORIGIN
					);
				} catch (err) {
					instance.iframe.contentWindow.postMessage(
						{
							type: 'HC_TOKEN_REFRESH_FAILED',
							instanceId,
							error: 'RENEWAL_REJECTED',
							detail: String(err && err.message)
						},
						CRM_ORIGIN
					);
				}
			} else {
				instance.iframe.contentWindow.postMessage(
					{ type: 'HC_TOKEN_REFRESH_FAILED', instanceId, error: 'NO_REFRESH_HANDLER' },
					CRM_ORIGIN
				);
			}
		}
	});

	const queue = (window.HelpCenter && window.HelpCenter.q) || [];
	window.HelpCenter = function (method, ...args) {
		if (typeof SDK[method] === 'function') SDK[method](...args);
		else report('unknown_method', { method: String(method) });
	};
	while (queue.length > 0) {
		const [method, ...args] = queue.shift();
		window.HelpCenter(method, ...args);
	}
})();
