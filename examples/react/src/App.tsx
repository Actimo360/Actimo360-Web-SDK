import { useMemo, useState } from 'react';
import { useHelpCenter } from './useHelpCenter';

const TREES = ['faq', 'guides', 'silent'] as const;

export function App() {
	const [treeId, setTreeId] = useState<(typeof TREES)[number]>('faq');
	const [signedIn, setSignedIn] = useState(false);
	const [tags, setTags] = useState('');

	const options = useMemo(() => {
		const filterTags = tags
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean);
		return {
			tenantSlug: 'acme',
			portalId: 'support',
			treeId,
			readyTimeoutMs: 5000,
			...(filterTags.length ? { filterTags } : {}),
			...(signedIn
				? {
						user: { id: 'demo-user' },
						// A real app returns the current access token from its auth layer.
						token: async () => 'demo-access-token',
						onRefreshToken: async () => 'demo-refreshed-token'
					}
				: {})
		};
	}, [treeId, signedIn, tags]);

	const { ref, status, error, events, reload } = useHelpCenter(options);

	return (
		<div
			style={{
				display: 'grid',
				gridTemplateColumns: '280px 1fr',
				minHeight: '100vh',
				fontFamily: 'system-ui'
			}}
		>
			<aside
				style={{
					padding: '1.5rem',
					borderRight: '1px solid #ddd',
					display: 'grid',
					gap: '0.75rem',
					alignContent: 'start'
				}}
			>
				<h1 style={{ fontSize: '1.1rem', margin: 0 }}>Help Center</h1>
				<label>
					Tree{' '}
					<select
						value={treeId}
						onChange={(e) => setTreeId(e.target.value as (typeof TREES)[number])}
					>
						{TREES.map((t) => (
							<option key={t} value={t}>
								{t === 'silent' ? 'silent (mock: never ready)' : t}
							</option>
						))}
					</select>
				</label>
				<label>
					Filter tags{' '}
					<input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="a, b" />
				</label>
				<label>
					<input
						type="checkbox"
						checked={signedIn}
						onChange={(e) => setSignedIn(e.target.checked)}
					/>{' '}
					Signed-in user
				</label>
				<button onClick={reload} disabled={status === 'idle' || status === 'error'}>
					Reload
				</button>
				<div
					style={{
						padding: '0.5rem',
						background:
							status === 'ready'
								? '#e3f7e3'
								: status === 'error' || status === 'timed-out'
									? '#fde3e3'
									: '#f3f3f3'
					}}
				>
					{status}
					{error ? `: ${error.code}` : ''}
				</div>
				{error?.hint ? <small>{error.hint}</small> : null}
				<pre
					style={{ font: '12px/1.4 ui-monospace, monospace', whiteSpace: 'pre-wrap', margin: 0 }}
				>
					{events.join('\n')}
				</pre>
			</aside>
			<main style={{ padding: '1.5rem', display: 'flex' }}>
				{/* The iframe is height: 100%, so this element needs a definite height. */}
				<div
					ref={ref}
					style={{
						flex: 1,
						height: 'calc(100vh - 3rem)',
						minHeight: 400,
						border: '1px solid #ddd',
						borderRadius: 8,
						overflow: 'hidden'
					}}
				/>
			</main>
		</div>
	);
}
