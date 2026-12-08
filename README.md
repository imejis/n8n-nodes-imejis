# n8n-nodes-imejis

The imejis community node for [n8n](https://n8n.io): turn an imejis design
into an image from any workflow, filling its text, image and colour fields from
earlier steps.

## Nodes

| Node           | Operation                     | What it does                                                                                     |
| -------------- | ----------------------------- | ------------------------------------------------------------------------------------------------ |
| imejis         | Image > Generate              | Renders one size. Output is the file (binary), a hosted URL or a signed URL.                     |
| imejis         | Image > Generate in All Sizes | Renders up to 25 size variations in one bulk call; returns one URL per size.                     |
| imejis         | Design > Find                 | Finds a design by name, newest first.                                                            |
| imejis Trigger | New Design                    | Polling trigger. The first poll records where it is; later polls emit new designs, oldest first. |

## Usage

Every example uses the same setup:

- An imejis design with a `headline` text layer and a `logo` image layer (any
  design works; its editable layers show up under **Design Fields**).
- An **imejis.io OAuth2 API** credential: in the node, open **Credential**,
  choose **Create new**, click **Connect**, approve, then **Test**.

The node runs once per incoming item, so the same settings render one image or
hundreds, depending on what feeds it.

### Main example: a share card for each blog post

An RSS, form or database node gives you items with `title` and `authorPhoto`.
You want a hosted PNG for each one, to post on social media.

1. Add **imejis** and choose **Image > Generate**.
2. **Design**: pick it **From List** (or switch to **By ID** and paste the ID).
3. **Design Fields**: fill only the layers you want to change. Empty fields
   keep the design's own values.
   - `headline: Text` → `{{ $json.title }}`
   - `logo: Image` → `{{ $json.authorPhoto }}` (any public image URL)
4. **Format**: `PNG`.
5. **Output**: `Public URL`.
6. **Options** (optional): **Add option > Size** renders another size of the
   design. Without it, the node renders the **Main Size**.

Output, one item per input item:

```json
{
  "design_id": "6650f1c2a9b3e4d5f6a7b8c9",
  "format": "png",
  "url": "https://cdn.imejis.io/renders/6650f1c2/headline-launch-day.png",
  "expires_at": null
}
```

Pass `{{ $json.url }}` to an X, LinkedIn, Slack or CMS node.

### Variation 1: one image as a file

Same settings, but set **Output** to `Binary File` (property name `data` by
default). The image itself comes out on the item, ready for **Send Email**
(attachment), **Google Drive > Upload**, **Slack > Upload file** or **S3**.
Nothing is stored on imejis.

```json
{
  "json": {
    "design_id": "6650f1c2a9b3e4d5f6a7b8c9",
    "format": "png",
    "url": null,
    "expires_at": null
  },
  "binary": { "data": { "mimeType": "image/png", "fileName": "abc123.png" } }
}
```

Use `JPEG` for smaller files (set **Options > JPEG Quality**, 1 to 100), `WebP`, or `PDF`.

### Variation 2: a private link that expires

Set **Output** to `Private URL` and **Expires In** to the minutes the link
should work (default 60, up to 10080, which is 7 days). Good for invoices,
certificates or anything personal.

```json
{
  "design_id": "6650f1c2a9b3e4d5f6a7b8c9",
  "format": "png",
  "url": "https://storage.imejis.io/…?X-Amz-Signature=…",
  "expires_at": "2026-12-05T08:00:00.000Z"
}
```

### Variation 3: many images, one per row

Put a **Google Sheets > Get Rows** (or any node that returns a list) before
imejis, with a `name` column. Map `headline: Text` → `{{ $json.name }}` and
keep **Output** = `Public URL`. Ten rows in gives ten images out, each with its
own `url`, in the same order, so a following **Google Sheets > Update Row** can
write each link back next to its name.

### Variation 4: every size of a design in one call (bulk)

For a design with size variations (for example square, story and banner),
choose **Image > Generate in All Sizes**.

1. **Design** and **Design Fields** as in the main example.
2. **Options > Sizes** (optional): leave it out for every size, or pick some
   (at most 25).
3. **Output**: `Public URL` or `Private URL`.

One call renders them all and returns one item with an entry per size:

```json
{
  "design_id": "6650f1c2a9b3e4d5f6a7b8c9",
  "count": 3,
  "succeeded": 3,
  "images": [
    {
      "size": "master",
      "url": "https://…/master.png",
      "format": "png",
      "expires_at": null,
      "ok": true,
      "error": null
    },
    {
      "size": "story",
      "url": "https://…/story.png",
      "format": "png",
      "expires_at": null,
      "ok": true,
      "error": null
    },
    {
      "size": "banner",
      "url": "https://…/banner.png",
      "format": "png",
      "expires_at": null,
      "ok": true,
      "error": null
    }
  ]
}
```

Add **Split Out** on `images` to get one item per size. A size that fails has
`ok: false` and its `error`; the node only fails if every size fails.

### Variation 5: find a design by name

**Design > Find** with **Name** = `Quote card` returns the matching
designs, newest first, one item each:

```json
{
  "id": "6650f1c2a9b3e4d5f6a7b8c9",
  "name": "Quote card",
  "render_code": "abc123",
  "width": 1080,
  "height": 1080,
  "thumbnail_url": "https://…",
  "editor_url": "https://app.imejis.io/designs-v2/view?id=abc123",
  "created_at": "2026-12-01T10:00:00.000Z",
  "updated_at": "2026-12-02T09:30:00.000Z"
}
```

Feed `{{ $json.id }}` into a following **Generate** with **Design** set
**By ID**.

### Variation 6: start a workflow when a design is created

The **imejis Trigger** (**New Design**) polls your account. The first poll only
remembers where it is; after that it emits each new design, oldest first, in
the same shape as Find.

### Variation 7: as a tool for an AI Agent

Attach the imejis node to an **AI Agent** node as a tool. Choose **Generate**, set **Output** = `Public URL`, and map `headline: Text` →
`{{ $fromAI('headline', 'Text for the card') }}`. Ask the agent "Make a card
that says Launch day" and it calls imejis and replies with the image URL.

### Quick check for reviewers

1. Create the credential: **Connect**, approve, **Test** shows the connection
   works.
2. **Generate** with Output = `Public URL`: open the returned `url`.
3. Same with Output = `Binary File`: the image shows in the output's Binary tab.
4. **Generate in All Sizes** on a design with several sizes: one URL per size.
5. **Find** with part of a design's name.
6. An **AI Agent** with imejis attached as a tool.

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
