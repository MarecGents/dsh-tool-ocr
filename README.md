---
description: "A model-facing tool over the official DeepSeek OCR API: recognize the text of PDF, Word, PowerPoint documents and images page by page, with the bounds, credential selection and error taxonomy of the built-in web tools."
kind: "package-reference"
---

# Document Text Recognition

`@marecgents/dsh-tool-ocr` · a DeepSeek Harness plugin

English | [中文](README.zh.md)

## Overview

`@marecgents/dsh-tool-ocr` gives the model one tool, `ocr`, that recognizes the text of a local
document or image with the [official DeepSeek OCR API](https://api-docs.deepseek.com/zh-cn/guides/ocr/)
(`POST https://api.deepseek.com/v1/tools/ocr`) and returns the text page by page. Choose it when an agent must read a scanned PDF, a slide deck, or a
photo of a page, rather than a file whose text it can already read. Each call sends one
`multipart/form-data` request, never stores the file in the Files API, and never hands it to a chat
model.

The plugin is a Host-only bundle written in plain ECMAScript modules: one Cordis row, no build step, no
install script, and no dependency of its own. It mirrors the packaging and behaviour of the built-in
`@deepseek-ai/dsh-tool-web` and `@deepseek-ai/dsh-web-deepseek-api`: a model-facing tool module, a
credential and transport module, live settings, localized display metadata,
and a detail document.

## Table of contents

- [Install](#install)
- [Credential modes](#credential-modes)
- [Use the tool](#use-the-tool)
- [Configuration](#configuration)
- [Failures and recovery](#failures-and-recovery)
- [Understand the implementation](#understand-the-implementation)
- [Model experience](#model-experience)
- [Development](#development)
- [Known limitations](#known-limitations)

-----

## Install

### From npm (recommended)

Install the bundle into the active profile with the Plugin Manager:

```text
plugin_manager install_bundle  target: "@marecgents/dsh-tool-ocr@alpha"
```

Or use **Plugins → Add plugin** with the same package spec.

### From a local tarball

```sh
npm pack --ignore-scripts
plugin_manager install_bundle  target: "<absolute path to the .tgz>"
```

### Why not a linked directory

A directory install links the checkout instead of copying it. The linked package sits outside the
profile, so its `@deepseek-ai/*` imports do not resolve against the running DSH installation, and the
row fails to activate with `ERR_MODULE_NOT_FOUND`. Install from the registry or from a tarball, both of
which place the package inside the profile.

The package resolves its neighbours (`@deepseek-ai/dsh-tools`, `@deepseek-ai/dsh-llm`,
`@deepseek-ai/schemastery`) from the running DSH installation, so it declares no runtime dependency.

### Minimal configuration

The bundle inserts its own row; no other setting is required:

```yaml
- insert:
    - id: tool-ocr
      name: '@marecgents/dsh-tool-ocr'
```

`ocr` needs the `tools`, `fs` and `systemPrompt` services, all of which a `dsh-base` profile mounts.
`fs` applies the sandbox policy to the file the model names. The credential services (`credentials` and
`deepseekAccount`) are read through `ctx.get` when a call runs, so the plugin starts even when one is
absent and reports the missing credential then.

## Credential modes

The plugin sends exactly one credential per call. `billing` chooses it, and an explicit endpoint
setting overrides the choice. All three modes below are live-editable, so switching needs no restart.

| Mode | Settings | What the request carries |
|---|---|---|
| Signed-in DeepSeek account | `billing: account` | The account credential, as the `x-dsh-auth-token` header, to the official origin |
| Given DeepSeek API key | `billing: api-key` | `Authorization: Bearer <key>` to the official origin |
| Custom endpoint + API key | `baseURL` and `apiKeyEnv` | The key named by `apiKeyEnv`, to `baseURL` + `/v1/tools/ocr` |

`billing: auto` (the default) follows the conversation: a Session whose latest model request used the
mounted `deepseek-account` route prefers that credential, and any other route tries the DeepSeek API key
first and the signed-in account second.

API keys are never written into this plugin's configuration. They live in the harness credential store,
and `apiKeyEnv` names the reference the plugin reads:

- `apiKeyEnv: DEEPSEEK_API_KEY` (or the reference you gave the key on the **Models** page) for the
  official endpoint.
- Any reference you like for a custom endpoint, for example `apiKeyEnv: MY_OCR_KEY`, once that
  reference holds the key.

Setting `baseURL` or `apiKeyEnv` makes the capability use only that endpoint and key, whatever
`billing` says — the same rule the built-in DeepSeek Search and Fetch APIs follow.

## Use the tool

| Parameter | Required | Meaning |
|---|---|---|
| `file` | yes | Path of the local file: PDF, DOC, DOCX, PPT, PPTX, PNG, JPEG, WebP, GIF, BMP or TIFF, at most 100 MiB. Absolute, or relative to the workspace. |
| `purpose` | no | `text_recognition` extracts a picture-free Word or PowerPoint file directly and recognizes every other file page by page; `rich_layout_recognition` recognizes every file page by page. Defaults to the configured `purpose`. |
| `pages` | no | 1-based pages to return, such as `1-5` or `1,3,7-9`. Omit for every page up to `maxPages`. |

The result carries the page text, each page's `finishReason`, the document's page count, and the token
usage the service reported. Page text is what the service produced: layout markers such as
`<｜ref｜>title</>[[52, 40, 948, 96]]` are preserved for page-by-page recognition, with coordinates
normalized to 0–1000 of the page width and height.

A document this session already recognized is served from memory. The service bills every page of a
request and a `pages` selection is applied after the response, so a second call that reads other pages
of the same document returns them without another upload and without another charge. Entries are keyed
by the file's content, so an edited file is recognized again, and at most four documents or 16 MiB of
text are held.

## Configuration

Every field except `timeoutMs` is live: the card's own page writes it to the active profile and the next
`ocr` call reads the new value. That page is the native one: the browser half registers into the
`plugins.bundle.config` slot keyed by this package name, so the controls render on the plugin card
between its description and its component rows — the same place `dsh-context` and the plugin market put
theirs.

| Field | Default | Meaning |
|---|---|---|
| `purpose` | `text_recognition` | Default `purpose` for a call that omits one |
| `maxPages` | `100` | Upper bound on pages one call returns |
| `maxOutputChars` | `200000` | Cap on the page characters one call returns |
| `billing` | `auto` | Credential to send: `auto`, `account`, or `api-key` |
| `baseURL` | unset | Own OCR endpoint base; `/v1/tools/ocr` is appended |
| `apiKeyEnv` | unset | Own OCR credential reference; `DEEPSEEK_API_KEY` when only `baseURL` is set |
| `timeoutMs` | `200000` | Cooperative tool-call budget, fixed at plugin start; the service stops a job 180 seconds after the upload starts |

## Failures and recovery

| Code | Meaning | Recovery |
|---|---|---|
| `INVALID_ARGS` | `file` is blank, `purpose` is unsupported, or `pages` is malformed | Fix the arguments; the file was not read |
| `OCR_FILE_UNREADABLE` | The path does not resolve to a readable regular file | Check the path, or the sandbox policy that owns it |
| `OCR_FILE_TOO_LARGE` | The file exceeds the 100 MiB limit | Send a smaller file or split it |
| `OCR_PROVIDER_CREDENTIAL_MISSING` | No credential would be sent | Sign in to DeepSeek, add an API key, or change `billing` |
| `OCR_PROVIDER_MISCONFIGURED` | A route or `DEEPSEEK_BASE_URL` setting does not resolve | Correct that provider's settings, or the launch environment |
| `OCR_PROVIDER_ERROR` | The service failed, or rejected the upload or the job | Read the message: a password, format, page-count or size failure cannot be retried, and the rest is temporary |
| `OCR_ABORTED` | The caller cancelled the call | None; the request stopped |

The tool asks for at most 15 concurrent jobs per account, as the service does. A client that disconnects
does not cancel a recognition that already started, and a successful job bills per 1,000 recognized
pages.

## Understand the implementation

### Design philosophy

The plugin keeps the split the built-in web tools use: the model-facing schema, bounds, and text live
apart from the endpoint, credential, and wire format. `src/format.js` and `src/target.js` have no
framework dependency at all, so the bounds, the formatting, and all three credential modes are covered
by `node --test` without a Cordis context. The transport reads a credential through
`ctx.get('credentials')` and `ctx.get('deepseekAccount')` rather than opening the store itself, so an API
key, the signed-in account, and a future credential kind need no change here.

### Source map

| File | Responsibility |
|---|---|
| `src/index.js` | Plugin name, injected services, the `Config` schema, and `apply` |
| `src/ocr.js` | The `ocr` tool definition, framework-facing argument validation, registration, and prompt guidance |
| `src/format.js` | Pure bounds, page selection, model-facing text, and presentation values |
| `src/target.js` | Pure credential and endpoint resolution for the three modes |
| `src/client.js` | The multipart upload, status taxonomy, and response decoding |
| `src/trust.js` | The model-visible label that keeps recognized text outside agent instructions |
| `cordis.patch.yml` | The one row this bundle inserts |
| `locale/*.json` | Plugin Manager title, description, and detail document per language |

### Call flow

1. The model calls `ocr` with a path, an optional `purpose`, and an optional `pages` selection.
2. `parseOcrArgs` enforces the file, purpose, and page bounds and turns them into `ToolArgsError`.
3. `ctx.fs.resolve` and `ctx.fs.readBytes` read the file inside the filesystem seam, so the sandbox
   policy decides whether the call may read it; the size is checked against the 100 MiB limit first.
4. `resolveOcrTarget` orders the account and API-key sources for the calling Agent's model route, and
   `recognize` sends the first source that releases a credential.
5. The response's pages are bounded by `maxPages` and `maxOutputChars`, and a cut is recorded in
   `truncated` so the model knows to ask for another page range.

## Model experience

The model sees one tool, `ocr`, with three parameters and one short guidance section in the system
prompt. The tool registers through `ctx.tools.register`, the registry entry point every DSH release
exposes, so a step declares it regardless of the credential state; the guidance appears while that
registration resolves for the viewing scope. A call that finds no credential fails with a structured
error naming the setting to change, rather than hiding the tool.

The result carries the canonical pages as lossless JSON, plus a rendered text block: a trust notice,
one `--- Page N ---` section per returned page with an incomplete page marked, an omitted-page note when
a bound cut text, and the token usage the service reported. The presentation meta carries the file name,
the document's page count, and the shown-page count, so a replayed call draws the same card without
re-reading the file.

## Development

No build step and no dependencies are needed; Node 22 or newer suffices.

```sh
node --test tests/*.spec.js          # offline unit tests (bounds, formatting, credential modes)
node scripts/check-package.mjs       # manifest, locale, icon and detail-document checks
node scripts/make-fixture.mjs        # regenerate the two-page PDF fixture
node scripts/account-smoke.mjs       # dry run: prints endpoint, fields and credential presence
node scripts/account-smoke.mjs --send  # one real POST; never prints the token
```

`scripts/account-smoke.mjs` reads the signed-in account token from `$DSH_HOME/.credentials.yaml`
(`~/.dsh` by default), reproduces exactly the multipart request the plugin sends, and prints the result
id, page count, and a short preview per page. It sends nothing without `--send`.

## Known limitations

- One file per call. A batch of files costs one request each, which also means one concurrent OCR slot
  each against the account's limit of 15.
- The file is buffered before upload, so a call holds its bytes in memory; 100 MiB is the service's
  ceiling, not a memory guarantee of this plugin.
- Text is returned as the service produced it: page text is not cleaned, reflowed, or de-hyphenated.
- The document is uploaded to the DeepSeek endpoint the credential belongs to and is billed per 1,000
  recognized pages. Disconnecting does not cancel a recognition that already started.
- `pages` selects pages after recognition completes; the whole file is always recognized and billed.
- The tool is Host-only: it registers no Client extension, so the chat shows the generic read card
  rather than a rendered page viewer.
- `timeoutMs` is read at plugin start, so changing it takes effect on the next profile load; the other
  fields apply to the next call.
