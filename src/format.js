/**
 * The `ocr` tool's model-facing halves with no framework dependency: argument
 * bounds, page selection, result bounds, model-facing text, and presentation
 * values. Keeping them here lets a plain `node --test` run them without loading
 * a Cordis context or reaching the network.
 * @module dsh-tool-ocr/format
 */

import { basename } from 'node:path'
import { DOCUMENT_CONTENT_NOTICE } from './trust.js'

/** Default cap on pages returned by one call. */
export const DEFAULT_OCR_MAX_PAGES = 100

/** Default cap on the complete page text one call returns, in characters. */
export const DEFAULT_OCR_MAX_OUTPUT_CHARS = 200_000

/** Default cooperative tool-call budget (ms). */
export const DEFAULT_OCR_TIMEOUT_MS = 200_000

/** Accepted `purpose` values, in the wire spelling the API requires. */
export const OCR_PURPOSES = ['text_recognition', 'rich_layout_recognition']

/** Purpose applied when the caller omits one. */
export const DEFAULT_OCR_PURPOSE = 'text_recognition'

/** Largest document the service accepts, in pages. */
export const OCR_MAX_DOCUMENT_PAGES = 1_000

/** Marker appended to page text the character cap shortened. */
const TRUNCATION_ELLIPSIS = '…'

/**
 * A rejected argument list, in the shape `ToolArgsError` reports so the tool can
 * rethrow it with the framework error the executor recognizes.
 */
export class OcrArgsError extends Error {
  /** @param violations - individual violations, in schema-walk order. */
  constructor(violations) {
    super(`invalid arguments: ${violations.join('; ')}`)
    this.name = 'OcrArgsError'
    this.violations = violations
  }
}

/** Narrow untrusted JSON to a readable object. */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** One line naming a page count. */
function pageCountLabel(count) {
  return `${count} page${count === 1 ? '' : 's'}`
}

/**
 * Cut text at `limit` characters without splitting a surrogate pair.
 * @param text - the text to cut.
 * @param limit - maximum number of UTF-16 code units to keep.
 * @returns the prefix, never ending inside a surrogate pair.
 */
function truncateText(text, limit) {
  if (text.length <= limit) return text
  const cut = Math.max(0, limit)
  const last = cut === 0 ? 0 : text.charCodeAt(cut - 1)
  // A high surrogate in the last kept position would be orphaned by the cut.
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? cut - 1 : cut)
}

/**
 * Parse one page selection into 0-based page indices.
 * @param text - the model's `pages` argument, such as `1-5,8`.
 * @param maxPages - the deployment's cap on selected pages.
 * @returns the selected indices, ascending and deduplicated.
 * @throws {OcrArgsError} when the text is not a valid 1-based page selection.
 */
export function parsePageSelection(text, maxPages) {
  const selected = new Set()
  for (const chunk of text.split(',')) {
    const part = chunk.trim()
    if (part.length === 0) continue
    const match = /^(\d+)(?:-(\d+))?$/u.exec(part)
    if (match === null) throw new OcrArgsError([`pages: ${JSON.stringify(part)} is not a page number or range`])
    const first = Number(match[1])
    const last = match[2] === undefined ? first : Number(match[2])
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first) {
      throw new OcrArgsError([`pages: ${JSON.stringify(part)} is not a valid 1-based page range`])
    }
    if (last > OCR_MAX_DOCUMENT_PAGES) {
      throw new OcrArgsError([`pages: ${JSON.stringify(part)} exceeds the ${OCR_MAX_DOCUMENT_PAGES} page limit`])
    }
    for (let page = first; page <= last; page++) selected.add(page - 1)
  }
  if (selected.size === 0) throw new OcrArgsError(['pages must select at least one page'])
  if (selected.size > maxPages) {
    throw new OcrArgsError([`pages must select at most ${maxPages} page${maxPages === 1 ? '' : 's'}`])
  }
  return [...selected].sort((left, right) => left - right)
}

/**
 * Format an OCR result as one model-facing text block.
 * @param result - the tool's canonical result value.
 * @returns the trust notice, one delimited section per returned page with its
 *   incompleteness marked, an omitted-page note when a bound cut text, and the
 *   token usage.
 */
export function formatOcrOutput(result) {
  const parts = [DOCUMENT_CONTENT_NOTICE, `DeepSeek OCR recognized ${pageCountLabel(result.pageCount)} with ${result.purpose}.`]
  for (const page of result.pages) {
    const incomplete = page.finishReason === 'length' ? ' (incomplete: this page reached its output limit)' : ''
    parts.push(`--- Page ${page.index + 1}${incomplete} ---\n${page.text}`)
  }
  if (result.pages.length === 0) parts.push('No page text was returned.')
  if (result.truncated) {
    parts.push(`(Showing ${result.pages.length} of ${pageCountLabel(result.pageCount)}. Pass \`pages\` to read another range.)`)
  }
  if (result.usage !== undefined) {
    parts.push(`Usage: ${result.usage.inputTokens} input tokens, ${result.usage.outputTokens} output tokens.`)
  }
  return parts.join('\n\n')
}

/**
 * Pending-call presentation: an OCR card titled by the file being recognized.
 * @param args - the raw tool arguments; the path feeds the title and the location.
 * @returns the generic card view (`kind: 'read'`) shown while the call runs.
 */
export function presentOcrCall(args) {
  return {
    card: 'generic',
    title: `OCR ${basename(args.file)}`,
    kind: 'read',
    rawInput: args.file,
    locations: [{ path: args.file }],
  }
}

/**
 * Project a validated `ocr` output value into its replayable presentation meta:
 * the file name, the document's page count, how many pages the answer carried,
 * and the truncation flag.
 * @param value - the canonical `ocr` output value.
 * @returns the meta, attached opaquely on the tool result and persisted with the session log.
 */
export function ocrMetaFromValue(value) {
  return {
    fileName: value.fileName,
    pageCount: value.pageCount,
    shownPages: value.pages.length,
    truncated: value.truncated,
  }
}

/**
 * Narrow opaque live or replayed result metadata to an OCR meta. Malformed
 * metadata returns `undefined` so presentation falls back to the generic card
 * instead of throwing during replay.
 * @param meta - result metadata.
 * @returns the validated meta, or `undefined` for absent or malformed data.
 */
export function ocrMetaFromResult(meta) {
  if (!isRecord(meta)) return undefined
  const { fileName, pageCount, shownPages, truncated } = meta
  if (typeof fileName !== 'string' || typeof truncated !== 'boolean') return undefined
  if (!Number.isInteger(pageCount) || !Number.isInteger(shownPages)) return undefined
  return { fileName, pageCount, shownPages, truncated }
}

/**
 * Completed-call presentation: the OCR card titled by the recognized file and
 * its page coverage. It sets no `content`, so a UI renders the same text the
 * model received.
 * @param args - the raw tool arguments.
 * @param result - the final model-facing tool result; `meta` carries the page counts.
 * @returns the result view, or `undefined` (generic card) on failure or malformed meta.
 */
export function presentOcrResult(args, result) {
  if (result.isError) return undefined
  const meta = ocrMetaFromResult(result.meta)
  if (meta === undefined) return undefined
  const coverage = meta.truncated
    ? `${meta.shownPages} of ${pageCountLabel(meta.pageCount)}`
    : pageCountLabel(meta.pageCount)
  return { card: 'generic', title: `OCR ${meta.fileName} — ${coverage}` }
}

/**
 * Apply the deployment's page and character bounds to one decoded result.
 * Selected pages outside the document are dropped silently, because the caller
 * cannot know the page count before the file is recognized.
 * @param result - the decoded OCR result.
 * @param fileName - the base name of the recognized file.
 * @param selection - 0-based page indices the caller asked for, or undefined for every page.
 * @param maxPages - the deployment's cap on returned pages.
 * @param maxOutputChars - the deployment's cap on returned page characters.
 * @returns the result the tool returns, with `truncated` set when a bound omitted recognized text.
 */
export function boundOcrResult(result, fileName, selection, maxPages, maxOutputChars) {
  const wanted = selection === undefined ? result.pages : result.pages.filter(page => selection.includes(page.index))
  const pages = []
  let used = 0
  let cut = false
  for (const page of wanted) {
    if (pages.length >= maxPages) { cut = true; break }
    const remaining = maxOutputChars - used
    if (remaining <= 0) { cut = true; break }
    if (page.text.length > remaining) {
      pages.push({
        ...page,
        text: `${truncateText(page.text, Math.max(0, remaining - TRUNCATION_ELLIPSIS.length))}${TRUNCATION_ELLIPSIS}`,
      })
      cut = true
      break
    }
    pages.push(page)
    used += page.text.length
  }
  return {
    id: result.id,
    fileName,
    purpose: result.purpose,
    pageCount: result.pageCount,
    pages,
    ...result.usage !== undefined ? { usage: result.usage } : {},
    truncated: cut,
  }
}
