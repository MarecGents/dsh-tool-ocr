/**
 * Register the model-facing `ocr` tool over the DeepSeek OCR API. This plugin
 * owns the tool schema, validation, prompt guidance, page and character bounds,
 * credential selection, upload framing, and error taxonomy; it never owns a
 * document format, which the service identifies from the file's bytes.
 *
 * The tool registers through `ctx.tools.register`, so a chat step declares it
 * regardless of the credential state; a call that finds no credential fails with
 * a structured `OCR_PROVIDER_CREDENTIAL_MISSING` error that names the setting to
 * change.
 *
 * Every setting except `timeoutMs` is volatile: the Plugin Manager form persists
 * it to the active profile, and the next call reads the new value.
 * @module @marecgents/dsh-tool-ocr
 */

import z from '@deepseek-ai/schemastery'
import {
  DEFAULT_OCR_MAX_OUTPUT_CHARS,
  DEFAULT_OCR_MAX_PAGES,
  DEFAULT_OCR_PURPOSE,
  DEFAULT_OCR_TIMEOUT_MS,
  OCR_PURPOSES,
  applyOcrTool,
} from './ocr.js'

export {
  DEFAULT_OCR_MAX_OUTPUT_CHARS,
  DEFAULT_OCR_MAX_PAGES,
  DEFAULT_OCR_PURPOSE,
  DEFAULT_OCR_TIMEOUT_MS,
  OCR_MAX_DOCUMENT_PAGES,
  OCR_PURPOSES,
  applyOcrTool,
  boundOcrResult,
  formatOcrOutput,
  ocrMetaFromResult,
  ocrMetaFromValue,
  parseOcrArgs,
  parsePageSelection,
  presentOcrCall,
  presentOcrResult,
} from './ocr.js'
export { OCR_MAX_FILE_BYTES, OCR_MAX_RESPONSE_BYTES, OcrError, decodeOcrResult } from './client.js'
export {
  DEEPSEEK_API_KEY_REF,
  DEEPSEEK_OCR_DEFAULT_BASE_URL,
  DEEPSEEK_OCR_PATH,
  resolveOcrTarget,
} from './target.js'
export { DOCUMENT_CONTENT_NOTICE } from './trust.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'tool-ocr'

/** Services required by the OCR tool; the credential services are read through `ctx.get` when a call runs. */
export const inject = ['tools', 'fs', 'systemPrompt']

/** Plugin config: the tool's bounds, its three credential modes, and its budget. */
export const Config = z.object({
  /** Default `purpose` for a call that omits one. Defaults to `text_recognition`. */
  purpose: z.union(OCR_PURPOSES).default(DEFAULT_OCR_PURPOSE).volatile(),
  /** Upper bound on pages returned by one `ocr` call. Defaults to 100. */
  maxPages: z.number().step(1).min(1).default(DEFAULT_OCR_MAX_PAGES).volatile(),
  /** Cap on source characters returned by one `ocr` call. Defaults to 200000. */
  maxOutputChars: z.number().step(1).min(1).default(DEFAULT_OCR_MAX_OUTPUT_CHARS).volatile(),
  /**
   * Credential `ocr` sends without {@link baseURL} and {@link apiKeyEnv}. `auto` uses the conversation's DeepSeek
   * account or API key while it chats on a DeepSeek model route, and on any other route the API key, then the
   * signed-in account; `account` uses only the signed-in account; `api-key` uses only the API key. Defaults to `auto`.
   */
  billing: z.union(['auto', 'account', 'api-key']).default('auto').volatile(),
  /**
   * Own OCR endpoint base including its optional path prefix; `/v1/tools/ocr` is appended. With only
   * {@link apiKeyEnv} set, the official base applies.
   */
  baseURL: z.string().volatile(),
  /** Own OCR credential reference. With only {@link baseURL} set, `DEEPSEEK_API_KEY` applies. */
  apiKeyEnv: z.string().role('credential-ref').volatile(),
  /**
   * Cooperative tool-call budget (ms), fixed at plugin start. The service allows 180 seconds from the start of the
   * upload, so the default leaves the request a margin to receive that answer. Defaults to 200000.
   */
  timeoutMs: z.number().step(1).min(1).default(DEFAULT_OCR_TIMEOUT_MS),
})

/**
 * Register the OCR tool. Its cooperative timeout budget is attached to the tool
 * as `ToolDefinition.timeoutMs` for `@deepseek-ai/dsh-tool-call-timeout-policy` to
 * enforce, and its `systemPrompt.section` registration is fiber-scoped, so no
 * manual teardown is needed.
 */
export function apply(ctx, config) {
  // schemastery (Config) has already filled every defaulted field and validated ranges.
  if (!Number.isInteger(config.timeoutMs) || config.timeoutMs < 1) {
    throw new Error('tool-ocr: timeoutMs must be a positive integer')
  }
  applyOcrTool(ctx, {
    timeoutMs: config.timeoutMs,
    settings: () => ({
      purpose: config.purpose.get(),
      maxPages: config.maxPages.get(),
      maxOutputChars: config.maxOutputChars.get(),
      billing: config.billing.get(),
      baseURL: config.baseURL.get(),
      apiKeyEnv: config.apiKeyEnv.get(),
      // The deployment base the account and API-key routes are derived from; an
      // empty value means the official origin.
      routeBaseURL: process.env.DEEPSEEK_BASE_URL,
    }),
  })
}
