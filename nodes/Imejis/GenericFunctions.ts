import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import {
	apiEndpoints,
	describeApiFailure,
	parseDesignPage,
	parseRenderConfig,
	renderEndpoints,
	softFailureMessage,
	sortFieldsForForm,
	type DesignPage,
	type FieldSpec,
	type SizeVariation,
} from './core';

export const CREDENTIAL_NAME = 'imejisOAuth2Api';

/** The render key this node creates and reuses on the connected account. */
export const RENDER_KEY_NAME = 'n8n';

export const api = apiEndpoints();
export const renderHost = renderEndpoints();

type Context = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

interface HttpFailure {
	status?: number;
	body?: unknown;
}

function decodeBody(body: unknown): unknown {
	let text: string | undefined;
	if (typeof body === 'string') text = body;
	else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
		text = Buffer.from(body as ArrayBuffer).toString('utf8');
	}
	if (text === undefined) return body;
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function failureOf(error: unknown): HttpFailure {
	const e = (error ?? {}) as {
		httpCode?: string;
		response?: { status?: number; data?: unknown; body?: unknown };
		cause?: { response?: { status?: number; data?: unknown; body?: unknown } };
	};
	const response = e.response ?? e.cause?.response;
	const status = response?.status ?? (e.httpCode ? Number(e.httpCode) : undefined);
	return { status, body: decodeBody(response?.data ?? response?.body) };
}

/** A failed request → a NodeApiError worded the same as the other integrations. */
export function toImejisError(
	ctx: Context,
	error: unknown,
	onRenderHost = false,
): NodeApiError {
	const { status, body } = failureOf(error);
	if (!status) {
		return new NodeApiError(ctx.getNode(), error as JsonObject);
	}
	const failure = describeApiFailure(status, body);
	const message =
		onRenderHost && status >= 400 && status < 500 && status !== 429
			? `[${status}] imejis could not render: ${failure.message}`
			: failure.message;
	return new NodeApiError(ctx.getNode(), error as JsonObject, {
		message,
		httpCode: String(status),
	});
}

/** A request to the API host with the OAuth token. */
export async function apiRequest<T = IDataObject>(
	this: Context,
	method: IHttpRequestMethods,
	url: string,
	options: { body?: IDataObject; qs?: IDataObject } = {},
): Promise<T> {
	let body: unknown;
	try {
		body = await this.helpers.httpRequestWithAuthentication.call(this, CREDENTIAL_NAME, {
			method,
			url,
			qs: options.qs,
			body: options.body,
			json: true,
		});
	} catch (error) {
		throw toImejisError(this, error);
	}
	const soft = softFailureMessage(body);
	if (soft) {
		throw new NodeApiError(this.getNode(), { message: soft } as JsonObject, { message: soft });
	}
	return body as T;
}

/** A request to the render host with a render key (it ignores the OAuth token). */
export async function renderRequest<T = IDataObject>(
	this: Context,
	renderKey: string,
	url: string,
	options: { body: IDataObject; qs?: IDataObject; binary?: boolean },
): Promise<T> {
	try {
		return (await this.helpers.httpRequest({
			method: 'POST',
			url,
			qs: options.qs,
			body: options.body,
			json: !options.binary,
			headers: {
				'dma-api-key': renderKey,
				...(options.binary ? { 'Content-Type': 'application/json' } : {}),
			},
			...(options.binary ? { encoding: 'arraybuffer' as const } : {}),
		})) as T;
	} catch (error) {
		throw toImejisError(this, error, true);
	}
}

export async function listDesigns(this: Context, page = 1, limit?: number): Promise<DesignPage> {
	return parseDesignPage(await apiRequest.call(this, 'GET', api.listDesigns(page, limit)));
}

export interface LoadedDesign {
	fields: FieldSpec[];
	renderCode: string;
	variations: SizeVariation[];
}

/** The render code the render host keys on: the last segment of the config's render URL. */
export function renderCodeFromConfig(render: string | undefined, fallback: string): string {
	if (!render) return fallback;
	const code = (render.split('?')[0] ?? '').split('/').filter(Boolean).pop();
	return code || fallback;
}

/** One `GET /designs/v2/{id}/config` → the fields (text first), render code and sizes. */
export async function loadDesign(this: Context, designId: string): Promise<LoadedDesign> {
	const parsed = parseRenderConfig(await apiRequest.call(this, 'GET', api.designConfig(designId)));
	return {
		fields: sortFieldsForForm(parsed.fields),
		renderCode: renderCodeFromConfig(parsed.render, designId),
		variations: parsed.variations,
	};
}

interface KeyDoc {
	name?: string;
	key?: string;
	active?: boolean;
}

/**
 * A render key for the connected account: reuse ours, else any active key,
 * else create ours. Same order as the other integrations.
 */
export async function getRenderKey(this: Context): Promise<string> {
	const list = await apiRequest.call<Context, [IHttpRequestMethods, string, { qs: IDataObject }], Promise<{ docs?: KeyDoc[] }>>(
		this,
		'GET',
		api.apiKeys,
		{ qs: { $limit: 100 } },
	);
	const docs = (list?.docs ?? []).filter((d) => !!d?.key);
	const reuse =
		docs.find((d) => d.name === RENDER_KEY_NAME && d.active) ??
		docs.find((d) => d.active) ??
		docs[0];
	if (reuse?.key) return reuse.key;
	const created = await apiRequest.call<Context, [IHttpRequestMethods, string, { body: IDataObject }], Promise<KeyDoc>>(
		this,
		'POST',
		api.apiKeysCreate,
		{ body: { name: RENDER_KEY_NAME } },
	);
	if (!created?.key) {
		const message =
			'imejis could not provide a render key for this account. Create an API key in imejis settings, then try again.';
		throw new NodeApiError(this.getNode(), { message } as JsonObject, { message });
	}
	return created.key;
}
