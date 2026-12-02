import type {
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { CREDENTIAL_NAME, listDesigns } from './GenericFunctions';
import { designOutput } from './Imejis.node';

export class ImejisTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'imejis Trigger',
		name: 'imejisTrigger',
		icon: { light: 'file:imejis.svg', dark: 'file:imejis.dark.svg' },
		group: ['trigger'],
		version: [1],
		description: 'Starts the workflow when a design is created in imejis',
		subtitle: 'New design',
		defaults: { name: 'imejis Trigger' },
		credentials: [{ name: CREDENTIAL_NAME, required: true }],
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				options: [
					{
						name: 'New Design',
						value: 'newDesign',
						description: 'A design is created in the connected workspace',
					},
				],
				default: 'newDesign',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const state = this.getWorkflowStaticData('node') as { lastCreatedAt?: string; seenIds?: string[] };
		const { designs } = await listDesigns.call(this, 1, 25);

		if (this.getMode() === 'manual') {
			const newest = designs[0];
			return newest ? [[{ json: designOutput(newest) }]] : null;
		}

		const last = state.lastCreatedAt;
		const seen = new Set(state.seenIds ?? []);
		if (!last) {
			// First poll after activation: remember where we are, emit nothing.
			state.lastCreatedAt = designs[0]?.createdAt ?? new Date().toISOString();
			state.seenIds = designs.filter((d) => d.createdAt === state.lastCreatedAt).map((d) => d.id);
			return null;
		}

		const fresh = designs.filter(
			(d) => d.createdAt && d.createdAt >= last && !seen.has(d.id),
		);
		if (!fresh.length) return null;

		const newest = fresh.map((d) => d.createdAt as string).sort().pop() as string;
		state.lastCreatedAt = newest;
		state.seenIds = designs.filter((d) => d.createdAt === newest).map((d) => d.id);

		return [fresh.reverse().map((d) => ({ json: designOutput(d) }))];
	}
}
