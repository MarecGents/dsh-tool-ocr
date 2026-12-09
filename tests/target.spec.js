/** Offline tests for the three credential modes; no network and no Cordis context. */

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isOcrReady, resolveOcrTarget } from '../src/target.js'

/**
 * A stand-in for `ctx.deepseekAuth` that reproduces the real ordering rules and
 * records every request, so a test can assert what the plugin asked for.
 * @param available - which credential kinds hold a value.
 */
function fakeAuth(available = { account: true, apiKey: true }) {
  const seen = []
  const candidate = (kind, endpoint, reference) => ({
    kind,
    endpoint,
    ...reference === undefined ? {} : { reference },
    configured: async () => (kind === 'account' ? available.account : available.apiKey),
    resolve: async () => (kind === 'account' ? available.account : available.apiKey)
      ? { kind, endpoint, headers: {} }
      : undefined,
  })
  const ctx = {
    deepseekAuth: {
      candidates(request) {
        seen.push(request)
        const own = request.connections?.['api-key']
        if (own !== undefined) {
          return [candidate('api-key', request.destination.url, own.reference)]
        }
        const routeKind = request.route === 'deepseek-account' ? 'account'
          : request.route === 'deepseek' ? 'api-key' : undefined
        const order = request.billing !== 'auto'
          ? [request.billing]
          : routeKind === 'account' ? ['account', 'api-key']
            : routeKind === 'api-key' ? ['api-key']
              : ['api-key', 'account']
        const endpoint = `https://api.deepseek.com${request.destination.path}`
        return order
          .filter(kind => request.accepts.includes(kind))
          .map(kind => candidate(kind, endpoint, kind === 'api-key' ? 'DEEPSEEK_API_KEY' : undefined))
      },
    },
  }
  return { ctx, seen }
}

const SETTINGS = { billing: 'auto', baseURL: undefined, apiKeyEnv: undefined, llmProvider: undefined }

describe('resolveOcrTarget: signed-in account and API key', () => {
  it('order follows the conversation route under auto billing', () => {
    const { ctx, seen } = fakeAuth()
    const offRoute = resolveOcrTarget(ctx, { ...SETTINGS })
    assert.deepEqual(offRoute.auth.sources.map(s => s.kind), ['api-key', 'account'])
    assert.equal(offRoute.custom, false)
    assert.deepEqual(seen[0].destination, { path: '/v1/tools/ocr' })
    assert.deepEqual(seen[0].accepts, ['account', 'api-key'])

    const accountRoute = resolveOcrTarget(ctx, { ...SETTINGS, llmProvider: 'deepseek-account' })
    assert.deepEqual(accountRoute.auth.sources.map(s => s.kind), ['account', 'api-key'])

    const keyRoute = resolveOcrTarget(ctx, { ...SETTINGS, llmProvider: 'deepseek' })
    assert.deepEqual(keyRoute.auth.sources.map(s => s.kind), ['api-key'])
  })

  it('an explicit billing sends only that kind', () => {
    const { ctx } = fakeAuth()
    assert.deepEqual(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'account' }).auth.sources.map(s => s.kind), ['account'])
    assert.deepEqual(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'api-key' }).auth.sources.map(s => s.kind), ['api-key'])
  })

  it('names the credential and the setting when none is available', () => {
    const { ctx } = fakeAuth()
    assert.match(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'account' }).auth.missingCredentialMessage, /sign in to DeepSeek/u)
    assert.match(resolveOcrTarget(ctx, { ...SETTINGS, billing: 'api-key' }).auth.missingCredentialMessage, /DEEPSEEK_API_KEY/u)
    assert.match(resolveOcrTarget(ctx, { ...SETTINGS }).auth.missingCredentialMessage, /DEEPSEEK_API_KEY/u)
  })
})

describe('resolveOcrTarget: custom endpoint and key', () => {
  it('sends only that key, to that endpoint', () => {
    const { ctx, seen } = fakeAuth()
    const target = resolveOcrTarget(ctx, { ...SETTINGS, baseURL: 'https://ocr.example.com', apiKeyEnv: 'MY_OCR_KEY' })
    assert.equal(target.custom, true)
    assert.deepEqual(target.auth.sources.map(s => s.kind), ['api-key'])
    assert.deepEqual(seen[0].destination, { url: 'https://ocr.example.com/v1/tools/ocr' })
    assert.deepEqual(seen[0].connections['api-key'], { baseURL: 'https://ocr.example.com', reference: 'MY_OCR_KEY' })
    assert.equal(seen[0].billing, 'api-key')
  })

  it('trims trailing slashes and defaults the key reference', () => {
    const { ctx, seen } = fakeAuth()
    resolveOcrTarget(ctx, { ...SETTINGS, baseURL: 'https://ocr.example.com/' })
    assert.deepEqual(seen[0].destination, { url: 'https://ocr.example.com/v1/tools/ocr' })
    assert.equal(seen[0].connections['api-key'].reference, 'DEEPSEEK_API_KEY')
  })

  it('a key reference alone keeps the official endpoint', () => {
    const { ctx, seen } = fakeAuth()
    resolveOcrTarget(ctx, { ...SETTINGS, apiKeyEnv: 'TEAM_KEY' })
    assert.deepEqual(seen[0].destination, { url: 'https://api.deepseek.com/v1/tools/ocr' })
    assert.equal(seen[0].connections['api-key'].reference, 'TEAM_KEY')
  })
})

describe('isOcrReady', () => {
  it('is ready when a source before any unreadable one holds a credential', async () => {
    const ready = fakeAuth({ account: true, apiKey: true })
    assert.equal(await isOcrReady(ready.ctx, { ...SETTINGS }), true)
    const onlyAccount = fakeAuth({ account: true, apiKey: false })
    assert.equal(await isOcrReady(onlyAccount.ctx, { ...SETTINGS }), true)
    const none = fakeAuth({ account: false, apiKey: false })
    assert.equal(await isOcrReady(none.ctx, { ...SETTINGS }), false)
  })

  it('refuses a misconfigured source before a usable one', async () => {
    const ctx = {
      deepseekAuth: {
        candidates: () => [
          { kind: 'api-key', unresolved: 'connection', error: new Error('no base URL') },
          { kind: 'account', configured: async () => true },
        ],
      },
    }
    assert.equal(await isOcrReady(ctx, { ...SETTINGS }), false)
  })
})
