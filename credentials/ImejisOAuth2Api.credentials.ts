import type { ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * Sign in with imejis. n8n registers its own OAuth client with imejis's
 * authorization server automatically (RFC 7591 dynamic client registration),
 * so users never enter a client ID or secret, and each n8n instance gets a
 * client with its own redirect URL. n8n discovers the authorization server from
 * https://api.imejis.io/.well-known/oauth-protected-resource.
 */
export class ImejisOAuth2Api implements ICredentialType {
	name = 'imejisOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'imejis.io OAuth2 API';

	documentationUrl = 'https://github.com/imejis/n8n-nodes-imejis?tab=readme-ov-file#credentials';

	icon = { light: 'file:../nodes/Imejis/imejis.svg', dark: 'file:../nodes/Imejis/imejis.dark.svg' } as const;

	properties: INodeProperties[] = [
		{
			displayName: 'Use Dynamic Client Registration',
			name: 'useDynamicClientRegistration',
			type: 'hidden',
			default: true,
		},
		{
			displayName: 'Server URL',
			name: 'serverUrl',
			type: 'hidden',
			default: 'https://api.imejis.io',
		},
	];

	/** "Test" on the credential: who is signed in, the same call the nodes rely on. */
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.imejis.io',
			url: '/auth/buildbase/oauth2/profile',
		},
	};
}
