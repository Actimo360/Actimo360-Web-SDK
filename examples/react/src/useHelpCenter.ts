import { useEffect, useRef, useState } from 'react';
import {
	HelpCenterError,
	type HelpCenterInstance,
	type InstanceState,
	type RenderOptions
} from '@actimo360/web-sdk';
import { helpCenter } from './help-center';

export type HelpCenterStatus = InstanceState | 'idle' | 'rendering' | 'error';

export interface UseHelpCenterResult {
	/** Attach to the element that should contain the Help Center. Give it a height. */
	ref: (element: HTMLDivElement | null) => void;
	status: HelpCenterStatus;
	error: HelpCenterError | null;
	events: string[];
	reload: () => void;
}

/**
 * Renders one Help Center tree into a container and tears it down when the options change or
 * the component unmounts. Options are compared by value so a new object literal per render is
 * fine.
 */
export function useHelpCenter(options: Omit<RenderOptions, 'mount'>): UseHelpCenterResult {
	const [element, setElement] = useState<HTMLDivElement | null>(null);
	const [status, setStatus] = useState<HelpCenterStatus>('idle');
	const [error, setError] = useState<HelpCenterError | null>(null);
	const [events, setEvents] = useState<string[]>([]);
	const instanceRef = useRef<HelpCenterInstance | null>(null);
	const optionsKey = JSON.stringify({
		...options,
		// Functions are not serialisable; their presence is what matters for the key.
		token: typeof options.token,
		refreshToken: typeof options.refreshToken,
		onRefreshToken: typeof options.onRefreshToken
	});
	const latestOptions = useRef(options);
	latestOptions.current = options;

	useEffect(() => {
		if (!element) return;
		let cancelled = false;
		const push = (line: string) => {
			setEvents((prev) => [`${new Date().toLocaleTimeString()} ${line}`, ...prev].slice(0, 50));
		};

		setStatus('rendering');
		setError(null);
		helpCenter
			.render({ ...latestOptions.current, mount: element, onExisting: 'replace' })
			.then((instance) => {
				if (cancelled) {
					instance.destroy();
					return;
				}
				instanceRef.current = instance;
				setStatus(instance.state);
				push(`rendered ${instance.id}`);
				instance.on('ready', ({ readyAfterMs }) => {
					setStatus('ready');
					push(`ready after ${readyAfterMs} ms`);
				});
				instance.on('timeout', ({ waitedMs }) => {
					setStatus('timed-out');
					push(`not ready after ${waitedMs} ms`);
				});
				instance.on('refresh-requested', () => push('embed requested a token refresh'));
				instance.on('credential-resolved', (e) => push(`credential ${e.step} resolved`));
				instance.on('credential-error', (e) => push(`credential ${e.step} failed`));
				instance.on('destroyed', ({ reason }) => push(`destroyed (${reason})`));
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				if (err instanceof HelpCenterError) {
					setError(err);
					setStatus('error');
					push(`${err.code}: ${err.message}`);
				} else {
					throw err;
				}
			});

		return () => {
			cancelled = true;
			instanceRef.current?.destroy();
			instanceRef.current = null;
		};
		// optionsKey captures every serialisable option; the ref holds the live functions.
	}, [element, optionsKey]);

	return {
		ref: setElement,
		status,
		error,
		events,
		reload: () => {
			const instance = instanceRef.current;
			if (!instance) return;
			setStatus('mounted');
			void instance.reload();
		}
	};
}
