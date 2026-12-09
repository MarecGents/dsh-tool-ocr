/**
 * Endpoint and credential selection for the three supported modes: the signed-in
 * DeepSeek account, a given DeepSeek API key, and a custom endpoint with its own
 * key.
 *
 * This build exposes no `deepseekAuth` service, so the sources are read from the
 * two services that do exist and that the built-in DeepSeek web providers also
 * use: `credentials.resolve`/`describe` for an API key by reference, and
 * `deepseekAccount.resolveToken`/`rejectToken` for the signed-in account. A
 * source releases its header only when it is asked, so nothing here reads a
 * credential while planning.
 * @module @marecgents/dsh-tool-ocr/target
 */

/** Path of the OCR operation under a DeepSeek origin. */
export const DEEPSEEK_OCR_PATH = '/v1/tools/ocr'

/** Official DeepSeek origin, used when the deployment configures no other. */
export const DEEPSEEK_OCR_DEFAULT_BASE_URL = 'https://api.deepseek.com'

/** Credential reference of the official DeepSeek API key. */
export const DEEPSEEK_API_KEY_REF = 'DEEPSEEK_API_KEY'

/** Route id of the mounted DeepSeek account provider, which bills with the sign-in. */
export const DEEPSEEK_ACCOUNT_ROUTE = 'deepseek-account'

/** Route id of the mounted DeepSeek API-key provider. */
export const DEEPSEEK_OFFICIAL_ROUTE = 'deepseek'

/** Identifier the credential diagnostics name. */
const PLUGIN = 'tool-ocr'

/** A string with content, or undefined for an absent or empty value. */
function nonEmpty(value) {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** The origin plus path an operation posts to, without doubling a trailing slash. */
function endpointOf(baseURL) {
  return `${baseURL.replace(/\/+$/u, '')}${DEEPSEEK_OCR_PATH}`
}

/** Read one credential-bearing service through `ctx.get`, or undefined when it is not mounted. */
function service(ctx, name) {
  return typeof ctx.get === 'function' ? ctx.get(name) : undefined
}

/**
 * One API key read by reference: the credential store when it is mounted, and
 * the launching environment only when it is not, which mirrors the shared
 * DeepSeek credential helpers.
 * @param ctx - context carrying the optional credentials service.
 * @param endpoint - absolute URL this source would post to.
 * @param reference - credential reference naming the key.
 * @returns the source.
 */
function apiKeySource(ctx, endpoint, reference) {
  return {
    kind: 'api-key',
    endpoint,
    reference,
    async configured() {
      const credentials = service(ctx, 'credentials')
      if (credentials !== undefined) return (await credentials.describe(reference)).configured
      return nonEmpty(process.env[reference]) !== undefined
    },
    async resolve() {
      let key
      const credentials = service(ctx, 'credentials')
      if (credentials !== undefined) {
        const hit = await credentials.resolve(reference)
        key = hit === undefined ? undefined : hit.value
      } else {
        key = nonEmpty(process.env[reference])
      }
      if (key === undefined) return undefined
      return { kind: 'api-key', endpoint, reference, headers: { authorization: `Bearer ${key}` } }
    },
  }
}

/**
 * The signed-in account token, which the account service releases only for a
 * destination it allows, sent in the account's own header.
 * @param ctx - context carrying the optional account service.
 * @param endpoint - absolute URL this source would post to.
 * @returns the source.
 */
function accountSource(ctx, endpoint) {
  return {
    kind: 'account',
    endpoint,
    async configured() {
      const account = service(ctx, 'deepseekAccount')
      return account === undefined ? false : (await account.resolveToken(endpoint)) !== undefined
    },
    async resolve() {
      const account = service(ctx, 'deepseekAccount')
      if (account === undefined) return undefined
      const token = await account.resolveToken(endpoint)
      if (token === undefined) return undefined
      return {
        kind: 'account',
        endpoint,
        headers: { 'x-dsh-auth-token': token },
        async reject() {
          try { await account.rejectToken(token) }
          catch (_invalidationFailed) { /* The request failure is what the caller reports. */ }
        },
      }
    },
  }
}

/** The credential order `auto` follows: a conversation on the account route prefers it. */
function autoOrder(route) {
  if (route === DEEPSEEK_ACCOUNT_ROUTE) return ['account', 'api-key']
  if (route === DEEPSEEK_OFFICIAL_ROUTE) return ['api-key']
  return ['api-key', 'account']
}

/**
 * Resolve the ordered credentials and endpoint of one OCR operation, without
 * reading a credential value.
 *
 * A configured `baseURL` or `apiKeyEnv` gives the capability its own endpoint and
 * key, so it sends only the API key; otherwise the DeepSeek account and the API
 * key compete in the order `billing` chooses.
 * @param ctx - context carrying the credentials and account services.
 * @param settings - the live endpoint, credential reference, billing, deployment base, and route.
 * @returns the ordered sources, the missing-credential diagnostic, and whether the endpoint is the caller's own.
 */
export function resolveOcrTarget(ctx, settings) {
  const ownBaseURL = nonEmpty(settings.baseURL)
  const ownReference = nonEmpty(settings.apiKeyEnv)
  const routeBaseURL = nonEmpty(settings.routeBaseURL) ?? DEEPSEEK_OCR_DEFAULT_BASE_URL
  if (ownBaseURL !== undefined || ownReference !== undefined) {
    const reference = ownReference ?? DEEPSEEK_API_KEY_REF
    const endpoint = endpointOf(ownBaseURL ?? routeBaseURL)
    return {
      custom: true,
      auth: {
        sources: [apiKeySource(ctx, endpoint, reference)],
        missingCredentialMessage: `DeepSeek OCR sends the API key under ${JSON.stringify(reference)} to its own endpoint,`
          + ` and no key is configured for ${JSON.stringify(reference)}. Guide the user to store the key under that`
          + ` reference on the Models page or in the launching environment, or to correct ${PLUGIN}.apiKeyEnv.`,
      },
    }
  }
  const endpoint = endpointOf(routeBaseURL)
  const order = settings.billing === 'auto' ? autoOrder(settings.llmProvider) : [settings.billing]
  const sources = order
    .filter(kind => kind === 'account' || kind === 'api-key')
    .map(kind => kind === 'account' ? accountSource(ctx, endpoint) : apiKeySource(ctx, endpoint, DEEPSEEK_API_KEY_REF))
  return {
    custom: false,
    auth: { sources, missingCredentialMessage: missingMessage(settings.billing, DEEPSEEK_API_KEY_REF) },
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
  return 'DeepSeek OCR uses this conversation\'s DeepSeek credential and found none: no key is configured for'
    + ` ${ref}, and no signed-in DeepSeek account is available. Guide the user to ${addKey}, or to sign in to DeepSeek.`
}
