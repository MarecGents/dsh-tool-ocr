/** Offline tests for the three credential modes; no network and no Cordis context. */

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { resolveOcrTarget } from '../src/target.js'

/**
 * A stand-in context carrying the two services this build exposes, so a test can
 * assert what the plugin asks for without a Cordis runtime.
 * @param options - which credential the fake store holds and whether the account is signed in.
 */
function fakeCtx(options = {}) {
  const state = { apiKey: 'sk-test', account: true, ...options }
  return {
    state,
    get(name) {
      if (name === 'credentials') {
        return {
          async describe(reference) { return { configured: state.apiKey !== undefined && state.reference === undefined } },
          async resolve(reference) {
            return state.apiKey === undefined ? undefined : { value: state.apiKey, ref: reference }
          },
        }
      }
      if (name === 'deepseekAccount') {
        return {
          async resolveToken(endpoint) { return state.account ? `token-for-${endpoint}` : undefined },
          async rejectToken() {},
        }
      }
      return undefined
    },
  }
}

const SETTINGS = { billing: 'auto', baseURL: undefined, apiKeyEnv: undefined, routeBaseURL: undefined, llmProvider: undefined }
const ENDPOINT = 'https://api.deepseek.com/v1/tools/ocr'

describe('resolveOcrTarget: account and API key', () => {
  it('orders the credential kinds by route under auto billing', () => {
    const ctx = fakeCtx()
    assert.deepEqual(resolveOcrTarget(ctx, { ...SETTINGS }).auth.sources.map(s => s.kind), ['api-key', 'account'])
    assert.deepEqual(
      resolveOcrTarget(ctx, { ...SETTINGS, llmProvider: 'deepseek-account' }).auth.sources.map(s => s.kind),
      ['account', 'api-key'],
    )
    assert.deepEqual(
      resolveOcrTarget(ctx, { ...SETTINGS, llmProvider: 'deepseek' }).auth.sources.map(s => s.kind),
      ['api-key'],
    )
  })

  it('an explicit billing sends only that kind', () => {
    const ctx = fakeCtx()
    assert.deepEqual(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'account' }).auth.sources.map(s => s.kind), ['account'])
    assert.deepEqual(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'api-key' }).auth.sources.map(s => s.kind), ['api-key'])
  })

  it('every official source posts to the same endpoint', () => {
    const ctx = fakeCtx()
    for (const source of resolveOcrTarget(ctx, { ...SETTINGS }).auth.sources) assert.equal(source.endpoint, ENDPOINT)
  })

  it('releases the documented header for each kind', async () => {
    const ctx = fakeCtx()
    const [apiKey, account] = resolveOcrTarget(ctx, { ...SETTINGS }).auth.sources
    assert.deepEqual((await apiKey.resolve()).headers, { authorization: 'Bearer sk-test' })
    assert.deepEqual((await account.resolve()).headers, { 'x-dsh-auth-token': `token-for-${ENDPOINT}` })
  })

  it('reports a source without a credential as absent', async () => {
    const ctx = fakeCtx({ apiKey: undefined, account: false })
    const [apiKey, account] = resolveOcrTarget(ctx, { ...SETTINGS }).auth.sources
    assert.equal(await apiKey.resolve(), undefined)
    assert.equal(await account.resolve(), undefined)
  })

  it('names the credential and the setting when none is available', () => {
    const ctx = fakeCtx()
    assert.match(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'account' }).auth.missingCredentialMessage, /sign in to DeepSeek/u)
    assert.match(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'api-key' }).auth.missingCredentialMessage, /DEEPSEEK_API_KEY/u)
    assert.match(resolveOcrTarget(ctx, { ...SETTINGS }).auth.missingCredentialMessage, /DEEPSEEK_API_KEY/u)
  })

  it('honours the deployment base for both official sources', () => {
    const ctx = fakeCtx()
    const target = resolveOcrTarget(ctx, { ...SETTINGS, routeBaseURL: 'https://api.example.com/' })
    assert.deepEqual(target.auth.sources.map(s => s.endpoint), [
      'https://api.example.com/v1/tools/ocr',
      'https://api.example.com/v1/tools/ocr',
    ])
  })
})

describe('resolveOcrTarget: custom endpoint and key', () => {
  it('sends only that key, to that endpoint', () => {
    const ctx = fakeCtx()
    const target = resolveOcrTarget(ctx, { ...SETTINGS, baseURL: 'https://ocr.example.com', apiKeyEnv: 'MY_OCR_KEY' })
    assert.equal(target.custom, true)
    assert.deepEqual(target.auth.sources.map(s => s.kind), ['api-key'])
    assert.equal(target.auth.sources[0].endpoint, 'https://ocr.example.com/v1/tools/ocr')
    assert.equal(target.auth.sources[0].reference, 'MY_OCR_KEY')
  })

  it('trims a trailing slash and defaults the key reference', () => {
    const ctx = fakeCtx()
    const target = resolveOcrTarget(ctx, { ...SETTINGS, baseURL: 'https://ocr.example.com/' })
    assert.equal(target.auth.sources[0].endpoint, 'https://ocr.example.com/v1/tools/ocr')
    assert.equal(target.auth.sources[0].reference, 'DEEPSEEK_API_KEY')
  })

  it('a key reference alone keeps the deployment endpoint', () => {
    const ctx = fakeCtx()
    const target = resolveOcrTarget(ctx, { ...SETTINGS, apiKeyEnv: 'TEAM_KEY' })
    assert.equal(target.auth.sources[0].endpoint, ENDPOINT)
    assert.equal(target.auth.sources[0].reference, 'TEAM_KEY')
  })
})
