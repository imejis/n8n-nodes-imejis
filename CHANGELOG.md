# Changelog

## 0.1.0 (unreleased)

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
