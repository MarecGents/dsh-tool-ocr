/**
 * The DeepSeek OCR transport: resolve one DeepSeek credential for the OCR
 * endpoint, upload one file as `multipart/form-data`, and decode the page
 * result. This module owns the endpoint, credential ordering, upload framing,
 * the HTTP status taxonomy, and response validation — never the model-facing
 * schema, which belongs to `./ocr.js`.
 *
 * `auto` follows the conversation: a Session whose latest model request used
 * the mounted `deepseek-account` route prefers that credential, and any other
 * conversation tries the API key first and the signed-in account second. A
 * capability with its own `baseURL` or `apiKeyEnv` uses only that endpoint and
 * key instead, whatever its billing.
 * @module dsh-tool-ocr/client
 */

import { HarnessError } from '@deepseek-ai/dsh-llm'

/** Path of the OCR operation under a DeepSeek origin. */
export const DEEPSEEK_OCR_PATH = '/v1/tools/ocr'

/** Official DeepSeek origin, used when the caller configures no base URL. */
export const DEEPSEEK_OCR_DEFAULT_BASE_URL = 'https://api.deepseek.com'

/** Largest accepted upload; the service answers 413 above it. */
export const OCR_MAX_FILE_BYTES = 100 * 1024 * 1024

/** Identifier the credential diagnostics name, and the plugin's loader name. */
const PLUGIN = 'tool-ocr'

/** Launch-environment variable naming the DeepSeek deployment. */
const DEEPSEEK_BASE_URL_ENV = 'DEEPSEEK_BASE_URL'

/** Advertised client identity; the service does not require one. */
const USER_AGENT = 'dsh-tool-ocr/0.1.0'

/**
 * Documented meaning of each upload-stage HTTP status. Recognition failures
 * arrive as HTTP 200 with an `error` body instead and are reported from there.
 */
const STATUS_MESSAGE = {
  400: 'DeepSeek could not accept the form: `purpose` is invalid or the file cannot be processed',
  402: 'The DeepSeek account has insufficient balance for OCR',
  408: 'The upload was too slow: it must finish within 120 seconds, with no pause longer than 30 seconds',
  413: `The file is larger than the ${OCR_MAX_FILE_BYTES / (1024 * 1024)} MiB OCR limit`,
  429: 'Too many OCR jobs are running for this DeepSeek account (at most 15 at once)',
  500: 'DeepSeek failed to upload the file or submit the OCR job',
  503: 'The OCR service is temporarily unavailable',
  504: 'Upload and submission exceeded the 180 second OCR limit',
}

/**
 * One OCR failure with its stable code. `OCR_PROVIDER_ERROR` covers a failed
 * request or an unusable response, `OCR_PROVIDER_MISCONFIGURED` an endpoint
 * whose settings do not resolve, and `OCR_PROVIDER_CREDENTIAL_MISSING` an
 * operation that found no credential to send.
 */
export class OcrError extends HarnessError {
  /**
   * @param message - model-facing description, including recovery guidance when the user must act.
   * @param code - stable failure code.
   * @param options - standard error options, such as the retained `cause`.
   */
  constructor(message, code, options) {
    super(message, code, options)
    this.name = 'OcrError'
  }
}

/** Narrow untrusted JSON to a readable object. */
export function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A string with content, or undefined for an absent or empty value. */
function nonEmpty(value) {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Join a configured base URL and the operation path without doubling the slash. */
function endpointOf(baseURL) {
  return `${baseURL.replace(/\/+$/u, '')}${DEEPSEEK_OCR_PATH}`
}

/** Whether `ctx.deepseekAuth` bound a credential kind to its endpoint. */
function isCandidate(candidate) {
  return !('unresolved' in candidate)
}

/**
 * Resolve the ordered credentials and endpoint of one OCR operation, without
 * reading a credential value.
 * @param ctx - context with the DeepSeek authentication service.
 * @param settings - the plugin's endpoint, credential reference, billing choice, and route.
 * @returns the ordered sources, the missing-credential diagnostic, and whether the endpoint is the caller's own.
 */
export function resolveOcrTarget(ctx, settings) {
  const ownBaseURL = nonEmpty(settings.baseURL)
  const ownReference = nonEmpty(settings.apiKeyEnv)
  if (ownBaseURL !== undefined || ownReference !== undefined) {
    const baseURL = ownBaseURL ?? DEEPSEEK_OCR_DEFAULT_BASE_URL
    const reference = ownReference ?? 'DEEPSEEK_API_KEY'
    const sources = ctx.deepseekAuth.candidates({
      consumer: PLUGIN,
      accepts: ['api-key'],
      billing: 'api-key',
      destination: { url: endpointOf(baseURL) },
      connections: { 'api-key': { baseURL, reference } },
    }).filter(isCandidate)
    return {
      custom: true,
      auth: {
        sources,
        missingCredentialMessage: `DeepSeek OCR sends the API key under ${JSON.stringify(reference)} to its own endpoint,`
          + ` and no key is configured for ${JSON.stringify(reference)}. Guide the user to export ${JSON.stringify(reference)}`
          + ` in the launching environment, or to correct ${PLUGIN}.apiKeyEnv.`,
      },
    }
  }
  const candidates = ctx.deepseekAuth.candidates({
    consumer: PLUGIN,
    accepts: ['account', 'api-key'],
    billing: settings.billing,
    route: settings.llmProvider,
    destination: { path: DEEPSEEK_OCR_PATH },
  })
  const reference = candidates.filter(isCandidate)
    .find(candidate => candidate.reference !== undefined)?.reference ?? 'DEEPSEEK_API_KEY'
  return {
    custom: false,
    auth: { sources: candidates, missingCredentialMessage: missingMessage(settings.billing, reference) },
  }
}

/**
 * Model-facing diagnostic for an operation that found no credential in any
 * source, naming the credential it tried and how the user fixes it.
 * @param billing - the configured credential choice.
 * @param reference - the API-key reference the operation looked for.
 * @returns the diagnostic.
 */
function missingMessage(billing, reference) {
  const ref = JSON.stringify(reference)
  const addKey = `add the DeepSeek API key on the Models page or export ${ref} in the launching environment`
  const setting = `${PLUGIN}.billing`
  const where = 'in this plugin\'s settings'
  if (billing === 'account') {
    return 'DeepSeek OCR bills only the signed-in DeepSeek account, and no signed-in DeepSeek account is available.'
      + ` The file was not uploaded. Guide the user to sign in to DeepSeek, or to set ${setting} to "api-key" or "auto" ${where}.`
  }
  if (billing === 'api-key') {
    return `DeepSeek OCR bills only the DeepSeek API key, and no key is configured for ${ref}. Guide the user to ${addKey},`
      + ` or to set ${setting} to "account" or "auto" ${where}.`
  }
  return 'DeepSeek OCR uses this conversation\'s DeepSeek credential and found none: the model route has no mounted'
    + ` DeepSeek account, no key is configured for ${ref}, and no signed-in DeepSeek account is available. Guide the user`
    + ` to ${addKey}, or to sign in to DeepSeek.`
}

/** Throw the operation's own cancellation error. */
export function ocrAborted(signal, fallback) {
  return new OcrError('DeepSeek OCR request aborted', 'OCR_ABORTED', {
    cause: signal?.aborted === true ? signal.reason : fallback,
  })
}

/** Throw the operation's own cancellation error when the caller already aborted. */
function throwIfAborted(signal) {
  if (signal?.aborted === true) throw ocrAborted(signal)
}

/** True for a fetch or `AbortSignal` abort. */
function isAbortError(error) {
  return error instanceof DOMException && error.name === 'AbortError'
}

/** The signal one request runs under: caller cancellation, the credential's withdrawal, and the hard ceiling. */
function requestSignal(signal, revoked, ceiling) {
  const signals = [signal, revoked, ceiling].filter(candidate => candidate !== undefined)
  if (signals.length === 0) return undefined
  return signals.length === 1 ? signals[0] : AbortSignal.any(signals)
}

/**
 * Release the credential of the first present source. A later source is not
 * read once an earlier one is present, fails to read, or is misconfigured.
 * @param auth - the caller's ordered sources, each bound to the OCR endpoint.
 * @param signal - cancellation for the credential lookups.
 * @returns the authorization of the first present source.
 */
async function authorize(auth, signal) {
  throwIfAborted(signal)
  for (const source of auth.sources) {
    throwIfAborted(signal)
    if (source.kind === 'misconfigured') throw new OcrError(source.message, 'OCR_PROVIDER_MISCONFIGURED')
    let authorization
    try {
      authorization = await source.resolve(signal)
    } catch (error) {
      if (signal?.aborted === true || isAbortError(error)) throw ocrAborted(signal, error)
      throw new OcrError(`DeepSeek OCR credential resolution failed: ${String(error)}`, 'OCR_PROVIDER_ERROR', { cause: error })
    }
    if (authorization !== undefined) return authorization
  }
  throw new OcrError(
    auth.missingCredentialMessage ?? 'DeepSeek OCR has no credential to send',
    'OCR_PROVIDER_CREDENTIAL_MISSING',
  )
}

/**
 * Add endpoint recovery instructions to a failure that occurred after the
 * request was chosen to be dispatched.
 * @param custom - whether the endpoint is the caller's own base URL.
 * @param endpoint - the dispatched endpoint.
 * @param message - the failure description.
 * @param cause - the underlying failure, when one exists.
 * @returns the provider failure naming both recoveries.
 */
function endpointError(custom, endpoint, message, cause) {
  const recovery = custom
    ? `OCR sends the API key under ${PLUGIN}.apiKeyEnv to ${PLUGIN}.baseURL. If that endpoint is not intended, guide the`
      + ` user to correct both settings, or to remove them so OCR uses the DeepSeek credential of the conversation.`
    : 'OCR derives this endpoint from the base URL of the DeepSeek model provider whose credential it uses. If that'
      + ` endpoint is not intended, guide the user to check that provider's base URL on the Models page, or to set`
      + ` ${PLUGIN}.baseURL to a trusted DeepSeek endpoint and ${PLUGIN}.apiKeyEnv to its API-key reference.`
  return new OcrError(
    `${message}\n\nThe OCR request used endpoint ${JSON.stringify(endpoint)}. ${recovery} Only the user should choose or`
    + ' change the endpoint.',
    'OCR_PROVIDER_ERROR',
    cause === undefined ? undefined : { cause },
  )
}

/** Read the provider's `error.message` from a failed HTTP response without throwing. */
async function readErrorDetail(response) {
  try {
    const parsed = await response.json()
    if (!isRecord(parsed)) return undefined
    const detail = isRecord(parsed.error) ? parsed.error.message : parsed.error
    if (typeof detail === 'string' && detail.length > 0) return detail
    return typeof parsed.message === 'string' && parsed.message.length > 0 ? parsed.message : undefined
  } catch (_unreadableBody) {
    // A gateway error body is often empty or not JSON; the status is already reported.
    return undefined
  }
}

/**
 * Report a recognition failure the service returned inside a successful HTTP
 * response. A password, a format, a page count, or a size failure cannot be
 * retried; everything else is temporary.
 * @param error - the response body's `error` member.
 * @returns the provider failure.
 */
function recognitionFailure(error) {
  const message = isRecord(error) && typeof error.message === 'string' && error.message.length > 0
    ? error.message
    : 'DeepSeek could not finish this OCR job'
  const permanent = /password-protected|could not be parsed|format is not supported|could not be decoded|more than 1000 pages|file is too large|cannot be processed/iu
    .test(message)
  const guidance = permanent
    ? 'Fix the file and upload it again; retrying the same file cannot succeed.'
    : 'The OCR service reports a temporary failure; retrying later may succeed.'
  return new OcrError(`DeepSeek OCR failed: ${message}\n\n${guidance}`, 'OCR_PROVIDER_ERROR')
}

/**
 * Validate and project the wire result into the tool's canonical value.
 * @param payload - the parsed response body.
 * @returns the bounded page result, with `truncated` left for the tool to set.
 */
export function decodeOcrResult(payload) {
  if (!isRecord(payload)) throw new OcrError('DeepSeek returned an invalid OCR response body', 'OCR_PROVIDER_ERROR')
  const { id, purpose, page_count: pageCount, pages, usage } = payload
  if (typeof id !== 'string' || typeof purpose !== 'string' || !Number.isInteger(pageCount)) {
    throw new OcrError('DeepSeek returned an OCR response without its result fields', 'OCR_PROVIDER_ERROR')
  }
  if (!Array.isArray(pages) || pages.length !== pageCount) {
    throw new OcrError('DeepSeek returned an OCR response whose page list does not match its page count', 'OCR_PROVIDER_ERROR')
  }
  return {
    id,
    purpose,
    pageCount,
    pages: pages.map((page, position) => {
      if (!isRecord(page) || !Number.isInteger(page.index) || typeof page.text !== 'string') {
        throw new OcrError('DeepSeek returned an OCR page without its index or text', 'OCR_PROVIDER_ERROR')
      }
      const finishReason = page.finish_reason === 'length' ? 'length' : 'stop'
      return { index: page.index >= 0 ? page.index : position, text: page.text, finishReason }
    }),
    ...isRecord(usage) ? {
      usage: {
        inputTokens: Number.isInteger(usage.input_tokens) ? usage.input_tokens : 0,
        outputTokens: Number.isInteger(usage.output_tokens) ? usage.output_tokens : 0,
        totalTokens: Number.isInteger(usage.total_tokens) ? usage.total_tokens : 0,
      },
    } : {},
    truncated: false,
  }
}

/**
 * Run one OCR operation: resolve a credential, upload the file, and decode the
 * page result.
 * @param ctx - context whose `deepseekAuth` releases the credential.
 * @param request - the target from {@link resolveOcrTarget} plus the file and purpose.
 * @param signal - caller cancellation, forwarded to the credential lookup and the request.
 * @returns the decoded OCR result.
 */
export async function recognize(ctx, request, signal) {
  throwIfAborted(signal)
  const { file, purpose, auth, custom, timeoutMs } = request
  const authorization = await authorize(auth, signal)
  const { endpoint } = authorization
  throwIfAborted(signal)
  const form = new FormData()
  form.set('purpose', purpose)
  form.set('file', new Blob([file.bytes], { type: file.mediaType }), file.name)
  const ceiling = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs)
  const live = requestSignal(signal, authorization.revoked, ceiling)
  /** The failure of an interrupted request: cancellation first, then the withdrawn credential. */
  const interrupted = (error) => {
    if (signal?.aborted === true) return ocrAborted(signal, error)
    if (authorization.revoked?.aborted === true) {
      return new OcrError(
        'The DeepSeek credential this OCR request carried was withdrawn before it finished. Guide the user to sign in'
        + ' again or to check that credential on the Models page; the endpoint does not need changing.',
        'OCR_PROVIDER_ERROR',
        { cause: error },
      )
    }
    return ceiling?.aborted === true ? new OcrError('DeepSeek OCR request timed out', 'OCR_PROVIDER_ERROR', { cause: error })
      : isAbortError(error) ? ocrAborted(signal, error) : undefined
  }
  let response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { ...authorization.headers, accept: 'application/json', 'user-agent': USER_AGENT },
      body: form,
      ...live !== undefined ? { signal: live } : {},
    })
  } catch (error) {
    throw interrupted(error) ?? endpointError(custom, endpoint, `DeepSeek OCR request failed: ${String(error)}`, error)
  }
  if (!response.ok) {
    const status = response.status
    const detail = await readErrorDetail(response)
    const documented = STATUS_MESSAGE[status] ?? `DeepSeek OCR API error (HTTP ${status})`
    const message = detail === undefined ? documented : `${documented}: ${detail}`
    if (status === 401) {
      try { await authorization.reject?.() }
      catch (_invalidationFailed) { /* The HTTP rejection stays the reported failure. */ }
      if (authorization.kind === 'account') {
        throw new OcrError(
          `${message}\n\nDeepSeek rejected the account sign-in used for this OCR request. Guide the user to sign in to`
          + ' DeepSeek again; the endpoint does not need changing.',
          'OCR_PROVIDER_ERROR',
        )
      }
    }
    throw endpointError(custom, endpoint, message)
  }
  let payload
  try {
    payload = await response.json()
  } catch (error) {
    const stopped = interrupted(error)
    if (stopped !== undefined) throw stopped
    throw endpointError(custom, endpoint, 'DeepSeek returned an unreadable OCR response body', error)
  }
  throwIfAborted(signal)
  if (isRecord(payload) && payload.error !== undefined) throw recognitionFailure(payload.error)
  return decodeOcrResult(payload)
}
