# n8n-nodes-imejis

The imejis community node for [n8n](https://n8n.io): turn an imejis design
into an image from any workflow, filling its text, image and colour fields from
earlier steps.

## Nodes

| Node           | Operation          | What it does                                                                                     |
| -------------- | ------------------ | ------------------------------------------------------------------------------------------------ |
| imejis         | Generate Image     | Renders one size. Output is the file (binary), a hosted URL or a signed URL.                     |
| imejis         | Generate All Sizes | Renders up to 25 size variations in one bulk call; returns one URL per size.                     |
| imejis         | Find Design        | Finds a design by name, newest first.                                                            |
| imejis Trigger | New Design         | Polling trigger. The first poll records where it is; later polls emit new designs, oldest first. |

## Credentials

The credential is **imejis.io OAuth2 API**. It uses n8n's dynamic client
registration: n8n reads `https://api.imejis.io/.well-known/oauth-protected-resource`,
finds the BuildBase authorization server, registers itself as a client
(RFC 7591) and signs in with PKCE. People only click **Connect** and approve;
there is no client ID or secret to paste, and none is stored in this package.

Needs an n8n version with dynamic client registration on the OAuth2 credential
(late 2025 or newer).

## How it renders

Lookups (designs, config, render keys) go to `api.imejis.io` with the OAuth
token. Renders go to `render.imejis.io` with a render key: the node reuses a key
named `n8n`, then any active key, then the first key, and creates one named
`n8n` only if the account has none. Everything else (URLs, field mapping,
override coercion, error wording) comes from the shared imejis integrations core,
copied into `nodes/Imejis/core/` because verified nodes cannot have runtime
dependencies.

## Install

On n8n Cloud, or self-hosted n8n with verified nodes on, search for **imejis**
in the nodes panel. On self-hosted n8n you can also install it from
**Settings > Community Nodes** with the package name `n8n-nodes-imejis`.

## Support

Questions and bugs: support@imejis.io, or open an issue on this repo.

## License

MIT
