/**
 * Register the model-facing `ocr` tool over the DeepSeek OCR API. This plugin
 * owns the tool schema, validation, prompt guidance, page and character bounds,
 * credential selection, upload framing, and error taxonomy; it never owns a
 * document format, which the service identifies from the file's bytes.
 *
 * The tool registers while the DeepSeek OCR endpoint can authenticate for the
 * Agent's chat route, so a step declares, dispatches, and describes it only when
 * ready. A tool that stays visible after a credential disappears fails with a
 * structured `OCR_PROVIDER_CREDENTIAL_MISSING` error instead.
 * @module dsh-tool-ocr
 */

import z from '@deepseek-ai/schemastery'
import {
  DEFAULT_OCR_MAX_OUTPUT_CHARS,
  DEFAULT_OCR_MAX_PAGES,
  DEFAULT_OCR_TIMEOUT_MS,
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
  isOcrReady,
  ocrMetaFromResult,
  ocrMetaFromValue,
  parseOcrArgs,
  parsePageSelection,
  presentOcrCall,
  presentOcrResult,
} from './ocr.js'
export { DEEPSEEK_OCR_DEFAULT_BASE_URL, DEEPSEEK_OCR_PATH, OCR_MAX_FILE_BYTES, OcrError } from './client.js'
export { DOCUMENT_CONTENT_NOTICE } from './trust.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'tool-ocr'

/** Services required by the OCR tool. */
export const inject = ['tools', 'fs', 'deepseekAuth', 'systemPrompt', 'agents']

/** Plugin config: the tool's bounds, budget, and DeepSeek endpoint. */
export const Config = z.object({
  /** Upper bound on pages returned by one `ocr` call. Defaults to 100. */
  maxPages: z.number().step(1).min(1).default(DEFAULT_OCR_MAX_PAGES),
  /** Cap on source characters returned by one `ocr` call. Defaults to 200000. */
  maxOutputChars: z.number().step(1).min(1).default(DEFAULT_OCR_MAX_OUTPUT_CHARS),
  /** Cooperative timeout budget (ms) for `ocr`. Defaults to 200000. */
  timeoutMs: z.number().step(1).min(1).default(DEFAULT_OCR_TIMEOUT_MS),
  /**
   * Credential `ocr` sends without {@link baseURL} and {@link apiKeyEnv}. `auto` uses the conversation's DeepSeek
   * account or API key while it chats on a DeepSeek model route, and on any other route the API key, then the
   * signed-in account; `account` uses only the signed-in account; `api-key` uses only the API key. Defaults to `auto`.
   */
  billing: z.union(['auto', 'account', 'api-key']).default('auto'),
  /**
   * Own OCR endpoint base including its optional path prefix; `/v1/tools/ocr` is appended. With only
   * {@link apiKeyEnv} set, the official base applies.
   */
  baseURL: z.string(),
  /** Own OCR credential reference. With only {@link baseURL} set, `DEEPSEEK_API_KEY` applies. */
  apiKeyEnv: z.string().role('credential-ref'),
})

/** Configured count, budget, and character caps must be positive integers. */
function assertPositiveInteger(name, value) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`tool-ocr: ${name} must be a positive integer`)
  }
}

/**
 * Register the OCR tool. Its cooperative timeout budget (`timeoutMs`, default
 * 200000) is attached to the tool as `ToolDefinition.timeoutMs` for
 * `@deepseek-ai/dsh-tool-call-timeout-policy` to enforce, and its
 * `systemPrompt.section` registration is fiber-scoped, so no manual teardown is
 * needed.
 */
export function apply(ctx, config) {
  // schemastery (Config) has already filled every defaulted field.
  assertPositiveInteger('maxPages', config.maxPages)
  assertPositiveInteger('maxOutputChars', config.maxOutputChars)
  assertPositiveInteger('timeoutMs', config.timeoutMs)
  applyOcrTool(ctx, {
    maxPages: config.maxPages,
    maxOutputChars: config.maxOutputChars,
    timeoutMs: config.timeoutMs,
    billing: config.billing,
    baseURL: config.baseURL,
    apiKeyEnv: config.apiKeyEnv,
  })
}
