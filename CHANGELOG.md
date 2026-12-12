# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres
to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.2] — 2026-12-12

### Changed

- A document this session already recognized is served from a bounded in-memory store instead of
  being uploaded and billed again. Page selections are applied locally, so reading other pages of
  the same document costs nothing after the first call. Entries are keyed by file content, an edited
  file is recognized again, and at most four documents or 16 MiB of text are held.

## [0.1.1] — 2026-12-10

### Added

- A 429 or 503 failure now reports the wait the service asks for, from its `Retry-After` header.
- A transport failure names its cause — an unresolvable host name, a refused connection, an
  unverifiable certificate — instead of surfacing `TypeError: fetch failed`.
- An empty file is refused before the upload, so the caller learns which file was empty instead of
  reading a 400 from the service.

### Changed

- The 429 message no longer states a concurrency limit: the OCR guide documents none.

### Fixed

- The provider's error body is capped and the detail kept in the message is trimmed, so a gateway
  error page cannot be buffered or bury the cause.

## [1.0.0] — 2026-12-10 · withdrawn

Published by mistake and deprecated the same day: the plugin is early-stage and does not promise
a stable 1.x API, so its first release is `0.1.0`. The version remains in the registry because npm
blocks deleting it with a token that bypasses 2FA; `latest` points at `0.1.0` and installing
`1.0.0` explicitly shows the deprecation warning. Do not depend on it.

## [0.1.0] — 2026-12-10

First stable release.

### Added

- The `ocr` tool: recognize the text of one local PDF, Word, PowerPoint document
  or image through the official DeepSeek OCR API (`POST /v1/tools/ocr`),
  returning the text page by page.
- Three credential modes: the signed-in DeepSeek account, a stored API key, and a
  custom endpoint with its own key reference. `automatic` follows the model route
  of the conversation, the same way the built-in web providers do.
- A configuration section on the plugin card, between the description and the
  component rows, registered into the host's `plugins.bundle.config` slot and
  built from the host's own `SettingsForm` and value-field primitives.
- Page bounds (`maxPages`, `maxOutputChars`), a default `purpose`, and a request
  timeout, all live-editable except the timeout.
- Display metadata in eight languages (`zh`, `en`, `ja`, `de`, `fr`, `es`, `pt`,
  `ru`) for both the plugin card and the configuration section.
- The document-content notice that keeps recognized text outside agent
  instructions.

### Notes

- Host-only bundle: one Cordis row, no build step, no install scripts, and no
  runtime dependencies of its own.
- Every wire failure carries a stable code and names the setting to change, so a
  missing credential never reads as a network failure.

[Unreleased]: https://github.com/MarecGents/dsh-tool-ocr/compare/v1.0.2...HEAD
[1.0.2]: https://github.com/MarecGents/dsh-tool-ocr/releases/tag/v1.0.2
[1.0.1]: https://github.com/MarecGents/dsh-tool-ocr/releases/tag/v1.0.1
[0.1.2]: https://github.com/MarecGents/dsh-tool-ocr/releases/tag/v0.1.2
[0.1.1]: https://github.com/MarecGents/dsh-tool-ocr/releases/tag/v0.1.1
[0.1.0]: https://github.com/MarecGents/dsh-tool-ocr/releases/tag/v0.1.0
