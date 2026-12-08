# Changelog

## 0.1.6

- **Size** (Generate), **Sizes** (Generate in All Sizes) and **JPEG Quality**
  move into an **Options** collection, as n8n's review asked. JPEG Quality
  still shows only when Format is JPEG. **Format** no longer accepts an
  expression. Workflows that set these at the top level need them set again
  under Options.

## 0.1.5

- README: a Usage section with a main worked example and variations (file,
  private link, one image per row, bulk sizes, find, trigger, AI Agent tool),
  each with its output shape, plus a quick check for reviewers.

## 0.1.4

- Fix: **Generate Image**'s size picker no longer shows 'The value "" is not
  supported'. It now defaults to **Main Size**, which is always in the list,
  even for designs without size variations.

## 0.1.3

- The credential's **Test** button checks the connection against the imejis
  profile endpoint, so a working sign-in shows "Connection tested successfully".

## 0.1.2

- Published through npm trusted publishing (GitHub OIDC), with no npm token.
- `repository.url` in the `git+https` form npm expects.

## 0.1.1

First published release. Same as 0.1.0, plus `publishConfig` so npm
accepts the provenance publish (0.1.0 was tagged but never reached npm).

## 0.1.0 (not published)

First release of the imejis node for n8n.

- Sign-in with imejis through OAuth with dynamic client registration, so
  nobody pastes a client ID or secret.
- **imejis** node: Generate Image (one size; file, hosted URL or signed URL),
  Generate All Sizes (up to 25 sizes in one bulk render) and Find Design.
- **imejis Trigger** node: polls for new designs.
- The design's editable fields load into a field mapper, so each text, image
  or colour override is its own input.
- Renders use a render key named "n8n", reused if it exists and created once
  if it does not.
