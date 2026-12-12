/**
 * The model-facing `ocr` tool: recognize the text of one local document or
 * image, page by page, with the DeepSeek OCR API. This module owns the
 * model-facing schema, the framework-facing validation error, registration, and
 * the prompt guidance; `./format.js` owns the pure bounds and formatting,
 * `./target.js` owns the credential decision, and `./client.js` owns the wire
 * format.
 * @module dsh-tool-ocr/ocr
 */

import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { createOcrCache, ocrCacheKey } from './cache.js'
import { OCR_MAX_FILE_BYTES, OcrError, recognize } from './client.js'
import {
  DEFAULT_OCR_PURPOSE,
  OCR_PURPOSES,
  OcrArgsError,
  boundOcrResult,
  formatOcrOutput,
  ocrMetaFromValue,
  parsePageSelection,
  presentOcrCall,
  presentOcrResult,
} from './format.js'
import { resolveOcrTarget } from './target.js'

export {
  DEFAULT_OCR_MAX_OUTPUT_CHARS,
  DEFAULT_OCR_MAX_PAGES,
  DEFAULT_OCR_PURPOSE,
  DEFAULT_OCR_TIMEOUT_MS,
  OCR_MAX_DOCUMENT_PAGES,
  OCR_PURPOSES,
  boundOcrResult,
  formatOcrOutput,
  ocrMetaFromResult,
  ocrMetaFromValue,
  parsePageSelection,
  presentOcrCall,
  presentOcrResult,
} from './format.js'

/** Model-facing `ocr` arguments. */
const OCR_PARAMETERS = {
  file: {
    type: 'string',
    required: true,
    description: 'Path of the local file to recognize: PDF, DOC, DOCX, PPT, PPTX, PNG, JPEG, WebP, GIF, BMP or TIFF, at most 100 MiB. An absolute path, or a path relative to the workspace.',
  },
  purpose: {
    type: 'string',
    enum: OCR_PURPOSES,
    description: 'text_recognition extracts text directly from a picture-free Word or PowerPoint file and recognizes every other file page by page; rich_layout_recognition recognizes every page of every file. Defaults to the purpose configured for this deployment.',
  },
  pages: {
    type: 'string',
    description: '1-based pages to return, such as "1-5" or "1,3,7-9". Omit for every page up to the configured cap.',
  },
}

/**
 * Validate the value constraints the schema DSL cannot express: the path is
 * non-blank, `purpose` is a supported value, and `pages` names pages the
 * deployment accepts. Exact duplicate page selections collapse after the bound
 * check. Throws `ToolArgsError` otherwise.
 * @param args - the schema-validated `ocr` arguments.
 * @param maxPages - the deployment's cap on pages returned by one call.
 * @param defaultPurpose - the configured purpose for a call that omits one.
 * @returns the accepted path, purpose, and page selection (0-based and ascending, or undefined for every page).
 */
export function parseOcrArgs(args, maxPages, defaultPurpose = DEFAULT_OCR_PURPOSE) {
  const violations = []
  const file = typeof args.file === 'string' ? args.file.trim() : ''
  if (file.length === 0) violations.push('file must be a non-empty path')
  const purpose = args.purpose ?? defaultPurpose
  if (!OCR_PURPOSES.includes(purpose)) violations.push(`purpose must be one of ${OCR_PURPOSES.join(', ')}`)
  let pages
  if (args.pages !== undefined) {
    try {
      pages = parsePageSelection(args.pages, maxPages)
    } catch (error) {
      if (!(error instanceof OcrArgsError)) throw error
      violations.push(...error.violations)
    }
  }
  if (violations.length > 0) throw new ToolArgsError(violations)
  return { file, purpose, pages }
}

/**
 * Read one local file through the filesystem seam, so the sandbox policy decides
 * whether this call may read it.
 * @param ctx - context whose `fs` service resolves and reads the path.
 * @param path - absolute path, or one relative to the filesystem's default base.
 * @param signal - aborts the resolve, the stat, or the read.
 * @returns the base name to send with the multipart part and the file's bytes.
 */
async function readLocalFile(ctx, path, signal) {
  let target
  try {
    target = await ctx.fs.resolve(path, { signal })
  } catch (error) {
    throw new OcrError(
      `OCR cannot read ${JSON.stringify(path)}: ${error instanceof Error ? error.message : String(error)}`,
      'OCR_FILE_UNREADABLE',
      { cause: error },
    )
  }
  const info = await ctx.fs.stat(target, signal)
  if (info === undefined) throw new OcrError(`No file exists at ${JSON.stringify(path)}`, 'OCR_FILE_UNREADABLE')
  if (info.type !== 'file') {
    throw new OcrError(`OCR needs a regular file, but ${JSON.stringify(path)} is a ${info.type}`, 'OCR_FILE_UNREADABLE')
  }
  if (info.size !== undefined && info.size > OCR_MAX_FILE_BYTES) {
    throw new OcrError(
      `The OCR limit is ${OCR_MAX_FILE_BYTES / (1024 * 1024)} MiB per file, and ${JSON.stringify(path)} is`
      + ` ${Math.ceil(info.size / (1024 * 1024))} MiB.`,
      'OCR_FILE_TOO_LARGE',
    )
  }
  const bytes = await ctx.fs.readBytes(target, signal, OCR_MAX_FILE_BYTES)
  return { name: basename(ctx.fs.processPath(target)), path: ctx.fs.processPath(target), bytes }
}

/**
 * Register the `ocr` tool and its system-prompt guidance. Each Agent sees the
 * tool while the DeepSeek OCR endpoint has a credential for its chat route, so a
 * step declares, dispatches, and describes it only when ready.
 *
 * @param ctx - context whose `tools` and `systemPrompt` registries receive the
 *   registrations; both are effect-scoped and unregister on plugin dispose.
 * @param options - the tool's fixed budget and a reader for its live settings.
 */
export function applyOcrTool(ctx, options) {
  // The service bills every page of every request and a page selection is
  // applied after the response, so a second call on the same document is served
  // from here instead of being uploaded and billed again.
  const cache = createOcrCache()
  const tool = defineTool({
    name: 'ocr',
    environment: 'independent',
    description: 'Recognize the text of one local PDF, Word, PowerPoint document or image through the official DeepSeek OCR API, page by page.',
    parameters: OCR_PARAMETERS,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string', required: true },
          fileName: { type: 'string', required: true },
          purpose: { type: 'string', required: true },
          pageCount: { type: 'integer', required: true },
          pages: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                index: { type: 'integer', required: true },
                text: { type: 'string', required: true },
                finishReason: { type: 'string', required: true },
              },
            },
          },
          usage: {
            type: 'object',
            additionalProperties: false,
            properties: {
              inputTokens: { type: 'integer', required: true },
              outputTokens: { type: 'integer', required: true },
              totalTokens: { type: 'integer', required: true },
            },
          },
          truncated: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatOcrOutput(value) }],
      presentationMeta: (_args, value) => ocrMetaFromValue(value),
    },
    timeoutMs: options.timeoutMs,
    // The request reads one immutable file and posts it; it mutates no parent-agent state.
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      // One settings snapshot serves the whole call, so a live edit cannot make
      // the bounds disagree with the credential the request was built for.
      const settings = options.settings()
      const request = parseOcrArgs(args, settings.maxPages, settings.purpose)
      const file = await readLocalFile(ctx, request.file, exec.signal)
      const cacheKey = ocrCacheKey(file.path, request.purpose, createHash('sha256').update(file.bytes).digest('hex'))
      let result = cache.get(cacheKey)
      if (result === undefined) {
        // The latest request context names the route that served the model request which called this tool.
        const llmProvider = exec.agent?.session.requestContext()?.provider
        const target = resolveOcrTarget(ctx, { ...settings, llmProvider })
        result = await recognize({
          file,
          purpose: request.purpose,
          ...target,
          timeoutMs: options.timeoutMs,
        }, exec.signal)
        cache.set(cacheKey, result)
      }
      return boundOcrResult(result, file.name, request.pages, settings.maxPages, settings.maxOutputChars)
    },
    presentCall: presentOcrCall,
    presentResult: (args, result) => presentOcrResult(args, result),
  })

  // `ctx.tools.register` is the registry API every DSH release exposes. The
  // per-Agent `AgentToolRegistry` gate is newer than the build this bundle must
  // run on, so the tool stays visible and fails with a structured credential
  // error when no credential resolves, which is the documented fallback.
  ctx.effect(() => ctx.tools.register(tool), `tool-ocr.${tool.name}`)

  ctx.systemPrompt.section({
    // Section orders are allocated centrally; this plugin has no allocated name,
    // so its guidance sits immediately after the web tools' guidance.
    name: 'tool:ocr',
    order: ctx.systemPrompt.getSectionOrder('TOOL_WEB_FETCH') + 1,
    text: ({ scope }) => ctx.tools.get(tool.name, scope) === undefined
      ? ''
      : 'ocr returns text recognized from one local document or image. Page sections are separated by'
        + ' `--- Page N ---`. A page marked incomplete reached its output limit. Layout markers such as'
        + ' `<｜ref｜>a title here</>[[52, 40, 948, 96]]` reproduce the document\'s own markers, with coordinates normalized to'
        + ' 0–1000 of the page width and height. Quote recognized text verbatim.',
    retirement: 'The ocr tool is no longer available. Its guidance no longer applies.',
  })
}
