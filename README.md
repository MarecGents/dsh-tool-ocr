---
description: "A model-facing OCR tool over the DeepSeek OCR API: recognize the text of PDF, Word, PowerPoint and image files page by page, with the bounds, credential selection and error taxonomy of the built-in web tools."
kind: "package-reference"
---

# dsh-tool-ocr

English | [中文](README.zh.md)

## Overview

`dsh-tool-ocr` gives the model one tool, `ocr`, that recognizes the text of a local document or image
with the [DeepSeek OCR API](https://api-docs.deepseek.com/zh-cn/guides/ocr/) and returns the text page
by page. Choose it when an agent must read a scanned PDF, a slide deck, or a photo of a page, rather
than a file whose text it can already read. The tool sends one `multipart/form-data` request per call,
never stores the file in the Files API, and never hands it to a chat model.

The plugin is a Host-only bundle: one Cordis row, no build step, no install script, and no dependency
of its own. It is written in plain ECMAScript modules and mirrors the packaging of `@deepseek-ai/dsh-tool-web`
and `@deepseek-ai/dsh-web-deepseek-api`: a model-facing tool module, a transport module, a readiness
module, localized display metadata, and a detail document.

## Table of contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model experience](#model-experience)
- [Known limitations](#known-limitations)

-----

<a id="use-this-package"></a>
## Use this package

### When to choose it

Choose this plugin when the agent must read text out of a file it cannot decode itself: a scanned PDF,
a photographed page, a DOCX or PPTX whose layout matters, or an image. It is not a replacement for the
filesystem tools: a plain text file is cheaper to read directly.

Two `purpose` values match the API:

- `text_recognition` (default) extracts a picture-free Word or PowerPoint file directly, and recognizes
  every other file page by page.
- `rich_layout_recognition` recognizes every file page by page, keeping layout markers and coordinates.

### Minimal configuration

The bundle inserts the row and needs no other setting:

```yaml
- insert:
    - id: tool-ocr
      name: dsh-tool-ocr
```

`ocr` needs the `tools`, `fs`, `deepseekAuth`, `systemPrompt` and `agents` services, all of which a
`dsh-base` profile mounts. `deepseekAuth` supplies the credential; `fs` applies the sandbox policy to
the file the model names.

### Configuration

| Field | Default | Meaning |
|---|---|---|
| `maxPages` | `100` | Upper bound on pages one `ocr` call returns |
| `maxOutputChars` | `200000` | Cap on the page characters one `ocr` call returns |
| `timeoutMs` | `200000` | Cooperative tool-call budget; the service stops a job 180 seconds after the upload starts |
| `billing` | `auto` | Credential to send: `auto`, `account`, or `api-key` |
| `baseURL` | unset | Own OCR endpoint base; `/v1/tools/ocr` is appended |
| `apiKeyEnv` | unset | Own OCR credential reference; `DEEPSEEK_API_KEY` when only `baseURL` is set |

`billing: auto` follows the conversation: a Session whose latest model request used the mounted
`deepseek-account` route prefers that credential, and any other route tries the DeepSeek API key first
and the signed-in account second. Setting `baseURL` or `apiKeyEnv` makes the capability use only that
endpoint and key, whatever `billing` says.

### Failures and recovery

| Code | Meaning | Recovery |
|---|---|---|
| `INVALID_ARGS` | `file` is blank, `purpose` is unsupported, or `pages` is malformed | Fix the arguments; the file was not read |
| `OCR_FILE_UNREADABLE` | The path does not resolve to a readable regular file | Check the path, or the sandbox policy that owns it |
| `OCR_FILE_TOO_LARGE` | The file exceeds the 100 MiB limit | Send a smaller file or split it |
| `OCR_PROVIDER_CREDENTIAL_MISSING` | No credential would be sent | Sign in to DeepSeek, add an API key, or change `billing` |
| `OCR_PROVIDER_MISCONFIGURED` | A route or `DEEPSEEK_BASE_URL` setting does not resolve | Correct that provider's settings, or the launch environment |
| `OCR_PROVIDER_ERROR` | The service failed, or rejected the upload or the job | Read the message: a password, format, page-count or size failure cannot be retried, and the rest is temporary |
| `OCR_ABORTED` | The caller cancelled the call | None; the request stopped |

## Understand the implementation

### Design philosophy

The plugin keeps the split the built-in web tools use: the model-facing schema, bounds, and text live
apart from the endpoint, credential, and wire format. `src/format.js` has no framework dependency at
all, so its bounds and formatting can be tested with `node --test` and no Cordis context. The transport
resolves a credential through `ctx.deepseekAuth` rather than reading a key itself, so an API key, the
signed-in account, and a future credential kind need no change here.

### Source map

| File | Responsibility |
|---|---|
| `src/index.js` | Plugin name, injected services, the `Config` schema, and `apply` |
| `src/ocr.js` | The `ocr` tool definition, framework-facing argument validation, registration, and prompt guidance |
| `src/format.js` | Pure bounds, page selection, model-facing text, and presentation values |
| `src/client.js` | Endpoint and credential resolution, the multipart upload, status taxonomy, and response decoding |
| `src/readiness.js` | Per-Agent visibility while the endpoint can authenticate for the chat route |
| `src/trust.js` | The model-visible label that keeps recognized text outside agent instructions |
| `cordis.patch.yml` | The one row this bundle inserts |
| `locale/*.json` | Plugin Manager title, description, and detail document per language |

### Call flow

1. The model calls `ocr` with a path, an optional `purpose`, and an optional `pages` selection.
2. `parseOcrArgs` enforces the file, purpose, and page bounds and turns them into `ToolArgsError`.
3. `ctx.fs.resolve` and `ctx.fs.readBytes` read the file inside the filesystem seam, so the sandbox
   policy decides whether the call may read it; the size is checked against the 100 MiB limit first.
4. `resolveOcrTarget` asks `ctx.deepseekAuth` for the credential candidates of the calling Agent's model
   route, and `recognize` sends the first credential that resolves.
5. The response's pages are bounded by `maxPages` and `maxOutputChars`, and a cut is recorded in
   `truncated` so the model knows to ask for another page range.

## Model experience

The model sees one tool, `ocr`, with three parameters and one short guidance section in the system
prompt. The guidance appears only while the tool is registered for the viewing scope, and its
`retirement` line removes it when the tool goes away.

The result carries the canonical pages as lossless JSON, plus a rendered text block: a trust notice,
one `--- Page N ---` section per returned page with an incomplete page marked, an omitted-page note
when a bound cut text, and the token usage the service reported. The presentation meta carries the file
name, the document's page count, and the shown-page count, so a replayed call draws the same card
without re-reading the file.

## Known limitations

- The plugin recognizes one file per call. A batch of files costs one request each, which also means one
  concurrent OCR slot each against the account's limit of 15.
- Text is returned as the service produced it: page text is not cleaned, reflowed, or de-hyphenated.
- The document is uploaded to the DeepSeek endpoint the credential belongs to, and is billed per 1,000
  recognized pages. A client that disconnects does not cancel a recognition that already started.
- `pages` selects pages after recognition completes; the whole file is always recognized and billed.
- The tool is Host-only: it registers no Client extension, so the chat shows the generic read card
  rather than a rendered page viewer.
- Bounds are deployment settings, not model arguments. A model that needs more than `maxPages` or
  `maxOutputChars` must ask for another page range, and only the deployment can raise the ceiling.
