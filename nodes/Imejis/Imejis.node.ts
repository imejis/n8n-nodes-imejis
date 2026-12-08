import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
	ResourceMapperFields,
	ResourceMapperValue,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import {
	BULK_MAX_ITEMS,
	buildOverrides,
	DELIVERY,
	designEditorUrl,
	designLabel,
	EXPIRES_IN_DEFAULT_MINUTES,
	EXPIRES_IN_MAX_MINUTES,
	fileNameFor,
	mimeTypeFor,
	OverrideError,
	parseStoredImage,
	QUALITY_MAX,
	QUALITY_MIN,
	RENDER_FORMATS,
	safeInputKey,
	toRenderDelivery,
	type DesignSummary,
	type FieldSpec,
} from './core';
import {
	CREDENTIAL_NAME,
	getRenderKey,
	listDesigns,
	loadDesign,
	renderHost,
	renderRequest,
} from './GenericFunctions';

/** Pages scanned by Find Design (100 designs a page). */
const FIND_MAX_PAGES = 5;

export const designOutput = (design: DesignSummary): IDataObject => ({
	id: design.id,
	name: design.name,
	render_code: design.renderCode,
	width: design.width ?? null,
	height: design.height ?? null,
	thumbnail_url: design.thumbnail ?? null,
	editor_url: designEditorUrl(design.renderCode),
	created_at: design.createdAt ?? null,
	updated_at: design.updatedAt ?? null,
});

const fieldType = (field: FieldSpec) => {
	switch (field.kind) {
		case 'number':
			return 'number' as const;
		case 'boolean':
			return 'boolean' as const;
		default:
			return 'string' as const;
	}
};

const toNumber = (v: unknown): number | undefined => {
	if (v === undefined || v === null || v === '') return undefined;
	const n = Number(v);
	return Number.isFinite(n) ? n : undefined;
};

const designParam = {
	displayName: 'Design',
	name: 'designId',
	type: 'resourceLocator' as const,
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The imejis design to render',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list' as const,
			typeOptions: { searchListMethod: 'searchDesigns', searchable: true },
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string' as const,
			placeholder: 'e.g. 6650f1c2a1b2c3d4e5f60718',
		},
	],
};

const renderOnly = { show: { resource: ['image'] } };
const generateOnly = { show: { resource: ['image'], operation: ['generate'] } };
const allSizesOnly = { show: { resource: ['image'], operation: ['generateAllSizes'] } };

/** The design's own size; the render host's default when no variation is sent. */
const MAIN_SIZE = 'master';

export class Imejis implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'imejis',
		name: 'imejis',
		icon: { light: 'file:imejis.svg', dark: 'file:imejis.dark.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Render images from imejis designs with the text, images and data you provide',
		defaults: { name: 'imejis' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: CREDENTIAL_NAME, required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Image', value: 'image' },
					{ name: 'Design', value: 'design' },
				],
				default: 'image',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['image'] } },
				options: [
					{
						name: 'Generate',
						value: 'generate',
						description: 'Render a design as a file or a URL',
						action: 'Generate an image',
					},
					{
						name: 'Generate in All Sizes',
						value: 'generateAllSizes',
						description: `Render a design in up to ${BULK_MAX_ITEMS} of its sizes and get a URL for each`,
						action: 'Generate an image in all sizes',
					},
				],
				default: 'generate',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['design'] } },
				options: [
					{
						name: 'Find',
						value: 'find',
						description: 'Find designs by name, exact matches first',
						action: 'Find designs by name',
					},
				],
				default: 'find',
			},
			{ ...designParam, displayOptions: renderOnly },
			{
				displayName: 'Design Fields',
				name: 'fields',
				type: 'resourceMapper',
				noDataExpression: true,
				default: { mappingMode: 'defineBelow', value: null },
				required: true,
				description: "The design's dynamic layers. Leave a field empty to keep the design's own value.",
				typeOptions: {
					loadOptionsDependsOn: ['designId.value'],
					resourceMapper: {
						resourceMapperMethod: 'getDesignFields',
						mode: 'add',
						fieldWords: { singular: 'field', plural: 'fields' },
						addAllFields: true,
						multiKeyMatch: false,
						supportAutoMap: false,
					},
				},
				displayOptions: renderOnly,
			},
			{
				displayName: 'Format',
				name: 'format',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'PNG', value: 'png' },
					{ name: 'JPEG', value: 'jpeg' },
					{ name: 'WebP', value: 'webp' },
					{ name: 'PDF', value: 'pdf' },
				],
				default: 'png',
				displayOptions: renderOnly,
			},
			{
				displayName: 'Output',
				name: 'output',
				type: 'options',
				options: [
					{
						name: 'Binary File',
						value: DELIVERY.FILE,
						description: 'The image as binary data for later nodes',
					},
					{
						name: 'Public URL',
						value: DELIVERY.HOSTED,
						description: 'Stored by imejis at a permanent public URL',
					},
					{
						name: 'Private URL',
						value: DELIVERY.SIGNED,
						description: 'Stored privately, with a URL that expires',
					},
				],
				default: 'file',
				displayOptions: generateOnly,
			},
			{
				displayName: 'Output',
				name: 'bulkOutput',
				type: 'options',
				options: [
					{ name: 'Public URL', value: DELIVERY.HOSTED },
					{ name: 'Private URL', value: DELIVERY.SIGNED },
				],
				default: 'hosted',
				displayOptions: allSizesOnly,
			},
			{
				displayName: 'Put Output File in Field',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				hint: 'The name of the output binary field to put the file in',
				displayOptions: {
					show: { resource: ['image'], operation: ['generate'], output: [DELIVERY.FILE] },
				},
			},
			{
				displayName: 'Expires In (Minutes)',
				name: 'expiresIn',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: EXPIRES_IN_MAX_MINUTES },
				default: EXPIRES_IN_DEFAULT_MINUTES,
				description: 'How long the private URL stays valid, up to 7 days',
				displayOptions: {
					show: { resource: ['image'], operation: ['generate'], output: [DELIVERY.SIGNED] },
				},
			},
			{
				displayName: 'Expires In (Minutes)',
				name: 'bulkExpiresIn',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: EXPIRES_IN_MAX_MINUTES },
				default: EXPIRES_IN_DEFAULT_MINUTES,
				description: 'How long the private URLs stay valid, up to 7 days',
				displayOptions: {
					show: {
						resource: ['image'],
						operation: ['generateAllSizes'],
						bulkOutput: [DELIVERY.SIGNED],
					},
				},
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				displayOptions: renderOnly,
				options: [
					{
						displayName: 'JPEG Quality',
						name: 'quality',
						type: 'number',
						typeOptions: { minValue: QUALITY_MIN, maxValue: QUALITY_MAX },
						default: 90,
						description: 'From 1 to 100. Only used when Format is JPEG.',
						displayOptions: { show: { '/format': ['jpeg'] } },
					},
					{
						displayName: 'Size Name or ID',
						name: 'size',
						type: 'options',
						default: MAIN_SIZE,
						description:
							'For designs with several sizes. "Main size" renders the design as designed. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
						typeOptions: {
							loadOptionsMethod: 'getSizeChoices',
							loadOptionsDependsOn: ['designId.value'],
						},
						displayOptions: { show: { '/operation': ['generate'] } },
					},
					{
						displayName: 'Size Names or IDs',
						name: 'sizes',
						type: 'multiOptions',
						default: [],
						description: `The sizes to render, at most ${BULK_MAX_ITEMS}. Leave empty for every size the design has. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.`,
						typeOptions: {
							loadOptionsMethod: 'getSizes',
							loadOptionsDependsOn: ['designId.value'],
						},
						displayOptions: { show: { '/operation': ['generateAllSizes'] } },
					},
				],
			},
			{
				displayName: 'Design Name',
				name: 'name',
				type: 'string',
				default: '',
				required: true,
				description: 'The name to look for. Case does not matter.',
				displayOptions: { show: { resource: ['design'], operation: ['find'] } },
			},
		],
	};

	methods = {
		listSearch: {
			async searchDesigns(
				this: ILoadOptionsFunctions,
				filter?: string,
				paginationToken?: string,
			): Promise<INodeListSearchResult> {
				const page = Number(paginationToken) || 1;
				const result = await listDesigns.call(this, page, 100);
				const wanted = (filter ?? '').trim().toLowerCase();
				return {
					results: result.designs
						.filter((d) => !wanted || d.name.toLowerCase().includes(wanted))
						.map((d) => ({
							name: designLabel(d),
							value: d.id,
							url: designEditorUrl(d.renderCode),
						})),
					paginationToken: result.hasNextPage ? String(page + 1) : undefined,
				};
			},
		},
		loadOptions: {
			async getSizes(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const designId = this.getNodeParameter('designId', undefined, {
					extractValue: true,
				}) as string;
				if (!designId) return [];
				const { variations } = await loadDesign.call(this, designId);
				return variations.map((v) => ({
					name: v.width && v.height ? `${v.name} (${v.width}×${v.height})` : v.name,
					value: v.id,
				}));
			},
			/**
			 * The single-size picker: the design's sizes, always including the main
			 * size, so the default is a listed value even for a design with no size
			 * variations (n8n rejects an options value that is not in the list).
			 */
			async getSizeChoices(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const designId = this.getNodeParameter('designId', undefined, {
					extractValue: true,
				}) as string;
				const main = { name: 'Main Size', value: MAIN_SIZE };
				if (!designId) return [main];
				const { variations } = await loadDesign.call(this, designId);
				const options = variations.map((v) => ({
					name: v.width && v.height ? `${v.name} (${v.width}×${v.height})` : v.name,
					value: v.id,
				}));
				return variations.some((v) => v.id === MAIN_SIZE) ? options : [main, ...options];
			},
		},
		resourceMapping: {
			async getDesignFields(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
				const designId = this.getNodeParameter('designId', undefined, {
					extractValue: true,
				}) as string;
				if (!designId) return { fields: [] };
				const { fields } = await loadDesign.call(this, designId);
				return {
					fields: fields.map((field) => ({
						id: safeInputKey(field.key),
						displayName: field.label,
						required: false,
						defaultMatch: false,
						canBeUsedToMatch: false,
						display: true,
						type: fieldType(field),
					})),
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				if (resource === 'design' && operation === 'find') {
					const designs = await findDesigns.call(this, this.getNodeParameter('name', i) as string);
					returnData.push(
						...designs.map((json) => ({ json, pairedItem: { item: i } })),
					);
					continue;
				}
				if (resource === 'image' && operation === 'generate') {
					returnData.push(await generateImage.call(this, i));
					continue;
				}
				if (resource === 'image' && operation === 'generateAllSizes') {
					returnData.push(await generateAllSizes.call(this, i));
					continue;
				}
				throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, {
					itemIndex: i,
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, {
						itemIndex: i,
						message: error.message,
						httpCode: error.httpCode ?? undefined,
					});
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

async function findDesigns(this: IExecuteFunctions, name: string): Promise<IDataObject[]> {
	const wanted = String(name ?? '').trim().toLowerCase();
	if (!wanted) return [];
	const exact: DesignSummary[] = [];
	const partial: DesignSummary[] = [];
	for (let page = 1; page <= FIND_MAX_PAGES; page++) {
		const result = await listDesigns.call(this, page, 100);
		for (const design of result.designs) {
			const lower = design.name.toLowerCase();
			if (lower === wanted) exact.push(design);
			else if (lower.includes(wanted)) partial.push(design);
		}
		if (exact.length || !result.hasNextPage) break;
	}
	return [...exact, ...partial].slice(0, 10).map(designOutput);
}

/** The render body from the mapped fields, or the reason a value is invalid. */
function overridesFrom(
	fields: FieldSpec[],
	values: IDataObject,
): { overrides: IDataObject } | { message: string } {
	try {
		return {
			overrides: buildOverrides(fields, values, (f) => safeInputKey(f.key)) as IDataObject,
		};
	} catch (error) {
		return {
			message: error instanceof OverrideError ? error.message : (error as Error).message,
		};
	}
}

async function prepareRender(this: IExecuteFunctions, i: number) {
	const designId = this.getNodeParameter('designId', i, '', { extractValue: true }) as string;
	const design = await loadDesign.call(this, designId);
	const mapped = this.getNodeParameter('fields', i, { value: null }) as ResourceMapperValue;
	const built = overridesFrom(design.fields, (mapped?.value ?? {}) as IDataObject);
	if ('message' in built) {
		throw new NodeOperationError(this.getNode(), built.message, { itemIndex: i });
	}
	const overrides = built.overrides;
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const picked = String(this.getNodeParameter('format', i, 'png'));
	const format = (RENDER_FORMATS as readonly string[]).includes(picked) ? picked : 'png';
	const formatParams: IDataObject = { format };
	if (format === 'jpeg') {
		const q = toNumber(options.quality);
		if (q !== undefined) {
			formatParams.quality = Math.min(QUALITY_MAX, Math.max(QUALITY_MIN, Math.round(q)));
		}
	}
	return { designId, ...design, overrides, format, formatParams, options };
}

const clampMinutes = (v: unknown) =>
	Math.min(
		EXPIRES_IN_MAX_MINUTES,
		Math.max(1, Math.round(toNumber(v) ?? EXPIRES_IN_DEFAULT_MINUTES)),
	);

async function generateImage(this: IExecuteFunctions, i: number): Promise<INodeExecutionData> {
	const { designId, renderCode, overrides, format, formatParams, options } =
		await prepareRender.call(this, i);
	const qs: IDataObject = { ...formatParams };
	const size = String(options.size ?? '');
	if (size && size !== MAIN_SIZE) qs.variation = size;
	const output = this.getNodeParameter('output', i, DELIVERY.FILE) as string;
	const delivery = toRenderDelivery(output);
	qs.delivery = delivery;
	if (delivery === 'signed') qs.expiresIn = clampMinutes(this.getNodeParameter('expiresIn', i));

	const renderKey = await getRenderKey.call(this);
	const url = renderHost.render(renderCode);

	if (delivery === 'stream') {
		const bytes = await renderRequest.call<
			IExecuteFunctions,
			[string, string, { body: IDataObject; qs: IDataObject; binary: boolean }],
			Promise<ArrayBuffer>
		>(this, renderKey, url, { body: overrides, qs, binary: true });
		const property = this.getNodeParameter('binaryPropertyName', i, 'data') as string;
		const binary = await this.helpers.prepareBinaryData(
			Buffer.from(bytes),
			fileNameFor(renderCode, format),
			mimeTypeFor(format),
		);
		return {
			json: { design_id: designId, format, url: null, expires_at: null },
			binary: { [property]: binary },
			pairedItem: { item: i },
		};
	}

	const stored = parseStoredImage(
		await renderRequest.call(this, renderKey, url, { body: overrides, qs }),
	);
	if (!stored) {
		const message = 'imejis rendered the design but returned no URL. Try again.';
		throw new NodeApiError(this.getNode(), { message } as JsonObject, { message, itemIndex: i });
	}
	return {
		json: {
			design_id: designId,
			format: stored.format ?? format,
			url: stored.url,
			expires_at: stored.expiresAt ?? null,
		},
		pairedItem: { item: i },
	};
}

interface BulkRow {
	variation?: string;
	success?: boolean;
	error?: string;
}

async function generateAllSizes(this: IExecuteFunctions, i: number): Promise<INodeExecutionData> {
	const { designId, renderCode, variations, overrides, formatParams, options } =
		await prepareRender.call(this, i);
	const raw = options.sizes;
	const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
	const picked = list.map((s) => String(s).trim()).filter(Boolean);
	let sizes = picked.length ? picked : variations.map((v) => v.id).filter(Boolean);
	if (!sizes.length) sizes = ['master'];
	if (sizes.length > BULK_MAX_ITEMS) {
		throw new NodeOperationError(
			this.getNode(),
			`Too many sizes: ${sizes.length}. A bulk render does at most ${BULK_MAX_ITEMS} at once, so pick fewer sizes.`,
			{ itemIndex: i },
		);
	}
	const delivery =
		this.getNodeParameter('bulkOutput', i, DELIVERY.HOSTED) === DELIVERY.SIGNED
			? 'signed'
			: 'hosted';
	const body: IDataObject = {
		designId: renderCode,
		variations: sizes,
		overrides,
		delivery,
		...formatParams,
	};
	if (delivery === 'signed') body.expiresIn = clampMinutes(this.getNodeParameter('bulkExpiresIn', i));

	const renderKey = await getRenderKey.call(this);
	const response = await renderRequest.call<
		IExecuteFunctions,
		[string, string, { body: IDataObject }],
		Promise<{ results?: BulkRow[] }>
	>(this, renderKey, renderHost.bulk, { body });

	const images = (response?.results ?? []).map((row) => {
		const stored = parseStoredImage(row);
		return {
			size: row.variation ?? 'master',
			url: stored?.url ?? null,
			format: stored?.format ?? (body.format as string),
			expires_at: stored?.expiresAt ?? null,
			ok: row.success !== false && !!stored?.url,
			error: row.error ?? null,
		};
	});
	const succeeded = images.filter((img) => img.ok).length;
	if (!succeeded) {
		const reason = images.find((img) => img.error)?.error;
		const message = `imejis rendered no sizes.${reason ? ` ${reason}` : ''}`;
		throw new NodeApiError(this.getNode(), { message } as JsonObject, { message, itemIndex: i });
	}
	return {
		json: { design_id: designId, count: images.length, succeeded, images },
		pairedItem: { item: i },
	};
}
