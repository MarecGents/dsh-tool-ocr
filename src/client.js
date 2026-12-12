/**
 * The DeepSeek OCR wire format: upload one file as `multipart/form-data`, read
 * the response incrementally, and decode the page result. This module owns the
 * request framing, the status taxonomy, and response validation — never the
 * endpoint or credential decision (`./target.js`) and never the model-facing
 * schema (`./ocr.js`).
 *
 * The response is read as a stream rather than with `Response.json()`: the
 * service keeps the connection alive with newlines while it recognizes, so the
 * body arrives in pieces, and a byte cap stops an unbounded body from being
 * buffered.
 * @module dsh-tool-ocr/client
 */

import { HarnessError } from '@deepseek-ai/dsh-llm'

/** The wait the service asks for, in seconds: `Retry-After` is either seconds or an HTTP date. */
function retryAfterSeconds(response) {
  const header = response.headers.get('retry-after')
  if (header === null) return undefined
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)
  const deadline = Date.parse(header)
  return Number.isNaN(deadline) ? undefined : Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
}


/** Largest accepted upload; the service answers 413 above it. */
export const OCR_MAX_FILE_BYTES = 100 * 1024 * 1024

/** Cap on one response body, well above the text of a 1,000-page document. */
export const OCR_MAX_RESPONSE_BYTES = 64 * 1024 * 1024

/** Identifier the diagnostics name, and the plugin's loader name. */
const PLUGIN = 'tool-ocr'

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
  429: 'Too many OCR jobs are running for this DeepSeek account; retry once the running ones finish',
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

/** What a transport failure most often means, keyed by the cause code the runtime reports. */
const NETWORK_REASON = {
  ENOTFOUND: 'the host name does not resolve',
  EAI_AGAIN: 'name resolution is temporarily unavailable',
  ECONNREFUSED: 'the connection was refused',
  ECONNRESET: 'the connection was reset',
  ETIMEDOUT: 'the connection timed out',
  UND_ERR_CONNECT_TIMEOUT: 'the connection timed out',
  CERT_HAS_EXPIRED: 'the endpoint certificate has expired',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'the endpoint certificate is self-signed',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'the endpoint certificate does not verify',
  ERR_TLS_CERT_ALTNAME_INVALID: 'the endpoint certificate does not match its host name, so something on this network may be intercepting the connection',
  SELF_SIGNED_CERT_IN_CHAIN: 'a self-signed certificate is in the chain, so something on this network may be intercepting the connection',
}

/**
 * The readable half of a transport failure: its cause code when the runtime
 * gives one, because `TypeError: fetch failed` alone does not say whether the
 * host name is wrong or the connection was refused.
 * @param error - the thrown transport error.
 * @returns a phrase naming the cause, or the error's own text when it has none.
 */
function networkFailure(error) {
  const code = error?.cause?.code ?? error?.code
  const reason = typeof code === 'string' ? NETWORK_REASON[code] : undefined
  return reason === undefined ? String(error) : `${reason} (${code})`
}

/** Read the provider's `error.message` from a failed HTTP response without throwing. */
/** Longest provider detail kept in a failure message; longer bodies are not read. */
const ERROR_DETAIL_BYTES = 64 * 1024

/** Longest provider detail that reaches the model, so one bad body cannot bury the cause. */
const ERROR_DETAIL_CHARS = 500

/**
 * The provider's own explanation of a failed request, when it sends one. A body
 * over the cap is not read at all: a gateway error page is the common case, and
 * buffering it would cost more than the status already says.
 * @param response - the failed response.
 * @returns the detail, or undefined when the body carries none.
 */
async function readErrorDetail(response) {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > ERROR_DETAIL_BYTES) return undefined
  try {
    const text = await response.text()
    if (text.length > ERROR_DETAIL_BYTES) return undefined
    const parsed = JSON.parse(text)
    if (isRecord(parsed) === false) return undefined
    const detail = isRecord(parsed.error) ? parsed.error.message : parsed.error
    if (typeof detail === 'string' && detail.length > 0) return detail.slice(0, ERROR_DETAIL_CHARS)
    return typeof parsed.message === 'string' && parsed.message.length > 0
      ? parsed.message.slice(0, ERROR_DETAIL_CHARS) : undefined
  } catch (_unreadableBody) {
    // A gateway error body is often empty or not JSON; the status is already reported.
    return undefined
  }
}

/**
 * Read a response body in windows and parse it as one JSON document.
 * @param response - the HTTP response whose body is read.
 * @param stopped - maps an interruption to the failure to report, or undefined.
 * @returns the parsed JSON value.
 * @throws {OcrError} when the body is unreadable, too large, or not JSON.
 */
async function readJsonBody(response, endpoint, custom, stopped) {
  const reader = response.body?.getReader()
  if (reader === undefined) {
    try { return await response.json() }
    catch (error) { throw stopped(error) ?? endpointError(custom, endpoint, 'DeepSeek returned an unreadable OCR response body', error) }
  }
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > OCR_MAX_RESPONSE_BYTES) {
        await reader.cancel()
        throw new OcrError(
          `DeepSeek returned more than the ${OCR_MAX_RESPONSE_BYTES / (1024 * 1024)} MiB OCR response this call reads.`,
          'OCR_PROVIDER_ERROR',
        )
      }
      chunks.push(value)
    }
  } catch (error) {
    throw error instanceof OcrError ? error
      : stopped(error) ?? endpointError(custom, endpoint, `Reading the OCR response failed: ${String(error)}`, error)
  }
  const joined = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder().decode(joined))
  } catch (error) {
    throw endpointError(custom, endpoint, 'DeepSeek returned an unreadable OCR response body', error)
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
 * @returns the page result, with `truncated` left for the tool to set.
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
 * @param request - the target from `resolveOcrTarget` plus the file, purpose, and budget.
 * @param signal - caller cancellation, forwarded to the credential lookup and the request.
 * @returns the decoded OCR result.
 */
export async function recognize(request, signal) {
  throwIfAborted(signal)
  const { file, purpose, auth, custom, timeoutMs } = request
  // A truncated or placeholder file would cost an upload and come back as a 400;
  // refuse it here while the caller can still name the file.
  if (file.bytes.length === 0) {
    throw new OcrError(`OCR needs a file with content, but ${JSON.stringify(file.name)} is empty.`, 'OCR_FILE_UNREADABLE')
  }
  const authorization = await authorize(auth, signal)
  const { endpoint } = authorization
  throwIfAborted(signal)
  const form = new FormData()
  form.set('purpose', purpose)
  form.set('file', new Blob([file.bytes], { type: 'application/octet-stream' }), file.name)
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
    throw interrupted(error) ?? endpointError(custom, endpoint, `DeepSeek OCR request failed: ${networkFailure(error)}`, error)
  }
  if (!response.ok) {
    const status = response.status
    const detail = await readErrorDetail(response)
    const documented = STATUS_MESSAGE[status] ?? `DeepSeek OCR API error (HTTP ${status})`
    // 429 and 503 are the statuses the service waits out; the others name a
    // property of the request or the account that the caller has to change.
    const wait = status === 429 || status === 503 ? retryAfterSeconds(response) : undefined
    const message = [documented, detail, wait === undefined ? undefined : `retry after ${wait} seconds`]
      .filter(part => part !== undefined).join(': ')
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
  const payload = await readJsonBody(response, endpoint, custom, interrupted)
  throwIfAborted(signal)
  if (isRecord(payload) && payload.error !== undefined) throw recognitionFailure(payload.error)
  return decodeOcrResult(payload)
}
