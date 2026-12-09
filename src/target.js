/**
 * Endpoint and credential selection for the three supported modes: the signed-in
 * DeepSeek account, a given DeepSeek API key, and a custom endpoint with its own
 * key. This module reads settings and asks `ctx.deepseekAuth` for candidates; it
 * never reads a credential value and never reaches the network, so the whole
 * decision is testable with a stub service.
 * @module dsh-tool-ocr/target
 */

/** Path of the OCR operation under a DeepSeek origin. */
export const DEEPSEEK_OCR_PATH = '/v1/tools/ocr'

/** Official DeepSeek origin, used when the caller configures no base URL. */
export const DEEPSEEK_OCR_DEFAULT_BASE_URL = 'https://api.deepseek.com'

/** Credential reference of the official DeepSeek API key. */
export const DEEPSEEK_API_KEY_REF = 'DEEPSEEK_API_KEY'

/** Identifier the credential diagnostics name, and the plugin's loader name. */
const PLUGIN = 'tool-ocr'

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
 *
 * A configured `baseURL` or `apiKeyEnv` gives the capability its own endpoint and
 * key, so it sends only the API key; otherwise the DeepSeek account and the API
 * key compete in the order `billing` chooses.
 * @param ctx - context with the DeepSeek authentication service.
 * @param settings - the live endpoint, credential reference, billing choice, and route.
 * @returns the ordered sources, the missing-credential diagnostic, and whether the endpoint is the caller's own.
 */
export function resolveOcrTarget(ctx, settings) {
  const ownBaseURL = nonEmpty(settings.baseURL)
  const ownReference = nonEmpty(settings.apiKeyEnv)
  if (ownBaseURL !== undefined || ownReference !== undefined) {
    const baseURL = ownBaseURL ?? DEEPSEEK_OCR_DEFAULT_BASE_URL
    const reference = ownReference ?? DEEPSEEK_API_KEY_REF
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
          + ` and no key is configured for ${JSON.stringify(reference)}. Guide the user to store the key under that`
          + ` reference on the Models page or in the launching environment, or to correct ${PLUGIN}.apiKeyEnv.`,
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
    .find(candidate => candidate.reference !== undefined)?.reference ?? DEEPSEEK_API_KEY_REF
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
export function missingMessage(billing, reference) {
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

/**
 * Whether the OCR endpoint would find a credential for the route, without
 * reading one. A misconfigured source answers false because the operation would
 * stop there too.
 * @param ctx - context with the DeepSeek authentication service.
 * @param settings - the live endpoint, credential reference, billing, and route.
 * @returns whether a source before any misconfigured or unreadable one is present.
 */
export async function isOcrReady(ctx, settings) {
  const { auth } = resolveOcrTarget(ctx, settings)
  for (const source of auth.sources) {
    if (source.kind === 'misconfigured') return false
    try { if (await source.configured()) return true }
    catch (_unreadableCredential) { return false }
  }
  return false
}
