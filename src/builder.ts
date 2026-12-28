import { isPlainObject } from './env.js';
import { HelpCenterError } from './errors.js';
import {
	asProvider,
	optionalCredential,
	optionalObject,
	optionalStringArray,
	requireNonEmptyString
} from './options.js';
import type {
	BuilderRenderOptions,
	CredentialProvider,
	HelpCenterBuilder,
	HelpCenterInstance,
	HelpCenterUser,
	RenderOptions
} from './types.js';

/** `client.render()`. The builder only collects options; rendering stays in one place. */
export type RenderFn = (options: RenderOptions) => Promise<HelpCenterInstance>;

/**
 * Collects `render()` options through chained calls. Every `with…()` validates its argument
 * immediately, stores a copy and returns the same builder.
 */
export class HelpCenterBuilderImpl implements HelpCenterBuilder {
	private readonly renderFn: RenderFn;
	private readonly draft: Omit<RenderOptions, 'mount'>;

	constructor(renderFn: RenderFn, tenantSlug: string, portalId: string, treeId: string) {
		const scope = 'getHelpCenter()';
		this.renderFn = renderFn;
		this.draft = {
			tenantSlug: requireNonEmptyString(tenantSlug, 'tenantSlug', scope),
			portalId: requireNonEmptyString(portalId, 'portalId', scope),
			treeId: requireNonEmptyString(treeId, 'treeId', scope)
		};
	}

	withFilterTags(...tags: string[]): this {
		const added = optionalStringArray(tags, 'filterTags', 'withFilterTags()') ?? [];
		this.draft.filterTags = [...(this.draft.filterTags ?? []), ...added];
		return this;
	}

	withTicketTags(...tags: string[]): this {
		const added = optionalStringArray(tags, 'categoryTags', 'withTicketTags()') ?? [];
		this.draft.categoryTags = [...(this.draft.categoryTags ?? []), ...added];
		return this;
	}

	withUser(user: HelpCenterUser): this {
		this.draft.user = requireObject(user, 'user', 'withUser()');
		return this;
	}

	withFormInitializers(values: Record<string, unknown>): this {
		this.draft.formInitializers = requireObject(
			values,
			'formInitializers',
			'withFormInitializers()'
		);
		return this;
	}

	withToken(token: string): this {
		this.draft.token = requireStringCredential(token, 'token', 'withToken()');
		return this;
	}

	withTokenAsync(provider: CredentialProvider): this {
		this.draft.token = requireProvider(provider, 'token', 'withTokenAsync()');
		return this;
	}

	withRefreshToken(refreshToken: string): this {
		this.draft.refreshToken = requireStringCredential(
			refreshToken,
			'refreshToken',
			'withRefreshToken()'
		);
		return this;
	}

	withRefreshTokenAsync(provider: CredentialProvider): this {
		this.draft.refreshToken = requireProvider(provider, 'refreshToken', 'withRefreshTokenAsync()');
		return this;
	}

	withOnRefreshToken(handler: () => string | null | undefined): this {
		this.draft.onRefreshToken = requireProvider(handler, 'onRefreshToken', 'withOnRefreshToken()');
		return this;
	}

	withOnRefreshTokenAsync(handler: CredentialProvider): this {
		this.draft.onRefreshToken = requireProvider(
			handler,
			'onRefreshToken',
			'withOnRefreshTokenAsync()'
		);
		return this;
	}

	async render(
		mount: string | Element,
		options: BuilderRenderOptions = {}
	): Promise<HelpCenterInstance> {
		if (!isPlainObject(options)) {
			throw new HelpCenterError(
				'INVALID_OPTIONS',
				'render(mount, options) expects options to be an object.'
			);
		}
		// Picked by name so the second argument can never replace what the chain collected.
		const { readyTimeoutMs, credentialTimeoutMs, onExisting }: BuilderRenderOptions = options;
		return this.renderFn({
			...this.draft,
			mount,
			...(readyTimeoutMs === undefined ? {} : { readyTimeoutMs }),
			...(credentialTimeoutMs === undefined ? {} : { credentialTimeoutMs }),
			...(onExisting === undefined ? {} : { onExisting })
		});
	}
}

function requireObject(value: unknown, option: string, scope: string): Record<string, unknown> {
	const copy = optionalObject(value, option, scope);
	if (copy === undefined) {
		throw new HelpCenterError(
			'INVALID_OPTIONS',
			`${scope} option "${option}" must be a plain object.`,
			{ hint: `Leave ${scope} out of the chain when there is no value.` }
		);
	}
	return copy;
}

/** Stored as a function so a logged or serialised builder never shows the value. */
function requireStringCredential(
	value: unknown,
	option: string,
	scope: string
): CredentialProvider {
	if (typeof value !== 'string') {
		throw new HelpCenterError('INVALID_OPTIONS', `${scope} option "${option}" must be a string.`, {
			hint: `Use ${scope.replace('()', 'Async()')} for a function, or leave the call out when there is no value.`
		});
	}
	return asProvider(value);
}

function requireProvider(value: unknown, option: string, scope: string): CredentialProvider {
	const provider = optionalCredential(value, option, false, scope);
	if (typeof provider !== 'function') {
		throw new HelpCenterError('INVALID_OPTIONS', `${scope} option "${option}" must be a function.`);
	}
	return provider;
}
