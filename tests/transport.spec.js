/**
 * The wire format, offline: request framing, status taxonomy, and response
 * validation, with `fetch` replaced by a stub. No network, no Cordis context.
 */

import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import {
  decodeOcrResult, isRecord, OcrError, recognize,
} from '../src/client.js'

const ENDPOINT = 'https://api.deepseek.com/v1/tools/ocr'

/** A response body shaped like the documented one. */
const PAYLOAD = {
  id: 'ocr-1',
  object: 'ocr.result',
  created: 1_700_000_000,
  purpose: 'text_recognition',
  page_count: 2,
  pages: [
    { index: 0, text: 'page one', finish_reason: 'stop' },
    { index: 1, text: 'page two' },
  ],
  usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
}

/** A configuration that resolves one API key to the official endpoint. */
function request(overrides = {}) {
  return {
    file: { name: 'a.pdf', bytes: new Uint8Array([1, 2, 3]) },
    purpose: 'text_recognition',
    custom: false,
    timeoutMs: undefined,
    auth: {
      missingCredentialMessage: 'no credential',
      sources: [{
        kind: 'api-key',
        endpoint: ENDPOINT,
        async configured() { return true },
        async resolve() { return { kind: 'api-key', endpoint: ENDPOINT, headers: { authorization: 'Bearer k' } } },
      }],
    },
    ...overrides,
  }
}

/** Replace `fetch` for one test and record what the transport sent. */
function stubFetch(handler) {
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return handler(url, init)
  }
  return calls
}

afterEach(() => { delete globalThis.fetch })

test('isRecord separates objects from every other JSON value', () => {
  assert.equal(isRecord({}), true)
  assert.equal(isRecord([]), false)
  assert.equal(isRecord(null), false)
  assert.equal(isRecord('x'), false)
})

test('decodeOcrResult returns the documented page, usage, and finish fields', () => {
  const result = decodeOcrResult(PAYLOAD)
  assert.equal(result.id, 'ocr-1')
  assert.equal(result.pageCount, 2)
  assert.deepEqual(result.pages.map(page => page.text), ['page one', 'page two'])
  assert.equal(result.pages[0].finishReason, 'stop')
  assert.deepEqual(result.usage, { inputTokens: 10, outputTokens: 5, totalTokens: 15 })
  assert.equal(result.truncated, false)
})

test('decodeOcrResult rejects a body that contradicts itself', () => {
  assert.throws(() => decodeOcrResult(null), OcrError)
  assert.throws(() => decodeOcrResult({ ...PAYLOAD, page_count: 3 }), /does not match its page count/u)
  assert.throws(() => decodeOcrResult({ ...PAYLOAD, page_count: 1, pages: [{ text: 'x' }] }), /without its index or text/u)
  assert.throws(() => decodeOcrResult({ id: 'x' }), /without its result fields/u)
})

test('recognize uploads the documented two-field multipart request', async () => {
  const calls = stubFetch(async () => new Response(JSON.stringify(PAYLOAD), { status: 200 }))
  const result = await recognize(request())

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, ENDPOINT)
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.authorization, 'Bearer k')
  assert.equal(calls[0].init.headers.accept, 'application/json')
  const form = calls[0].init.body
  assert.ok(form instanceof FormData, 'the body is multipart/form-data')
  assert.equal(form.get('purpose'), 'text_recognition')
  assert.equal(form.get('file').name, 'a.pdf', 'the file keeps its name')
  assert.deepEqual(new Uint8Array(await form.get('file').arrayBuffer()), new Uint8Array([1, 2, 3]))
  assert.equal(result.pageCount, 2)
})

test('recognize reads a body that the service pads with keep-alive newlines', async () => {
  stubFetch(async () => new Response(`\n\n\n${JSON.stringify(PAYLOAD)}`, { status: 200 }))
  const result = await recognize(request())
  assert.equal(result.pageCount, 2)
})

test('recognize maps a rejected request to the documented failure', async () => {
  stubFetch(async () => new Response('{"error":{"message":"too large"}}', { status: 413 }))
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError, 'the failure is an OcrError')
    assert.match(error.message, /too large/u, 'the provider detail is kept')
    return true
  })
})

test('recognize refuses an empty file before spending an upload', async () => {
  const calls = stubFetch(async () => new Response(JSON.stringify(PAYLOAD), { status: 200 }))
  await assert.rejects(recognize(request({ file: { name: 'empty.txt', bytes: new Uint8Array([]) } })), (error) => {
    assert.ok(error instanceof OcrError)
    assert.match(error.message, /is empty/u)
    return true
  })
  assert.equal(calls.length, 0, 'nothing was uploaded')
})

test('recognize names the cause of a transport failure', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }) })
  }
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError)
    assert.match(error.message, /the host name does not resolve \(ENOTFOUND\)/u)
    return true
  })
})

test('recognize names a TLS interception as such', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('fetch failed', {
      cause: Object.assign(new Error('altname'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }),
    })
  }
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError)
    assert.match(error.message, /does not match its host name/u)
    return true
  })
})

test('recognize ignores a failure body larger than the detail cap', async () => {
  stubFetch(async () => new Response('<html>gateway</html>', {
    status: 502, headers: { 'content-type': 'text/html', 'content-length': '9999999' },
  }))
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError)
    assert.doesNotMatch(error.message, /gateway/u, 'the page is not read or reported')
    assert.match(error.message, /HTTP 502/u, 'the status alone names the failure')
    return true
  })
})

test('recognize trims a long provider detail', async () => {
  stubFetch(async () => new Response(JSON.stringify({ error: { message: 'x'.repeat(5000) } }), {
    status: 400, headers: { 'content-type': 'application/json' },
  }))
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError)
    assert.doesNotMatch(error.message, /x{600}/u, 'the detail is trimmed, not forwarded whole')
    assert.match(error.message, /x{100}/u, 'a usable prefix of the detail survives')
    return true
  })
})

test('recognize reports the wait the service asks for', async () => {
  stubFetch(async () => new Response('{}', { status: 429, headers: { 'retry-after': '30' } }))
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError)
    assert.match(error.message, /retry after 30 seconds/u)
    return true
  })
})

test('recognize reads a Retry-After date as well as a count of seconds', async () => {
  const at = new Date(Date.now() + 40_000).toUTCString()
  stubFetch(async () => new Response('{}', { status: 503, headers: { 'retry-after': at } }))
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError)
    const seconds = Number(/retry after (\d+) seconds/u.exec(error.message)?.[1])
    assert.ok(seconds >= 30 && seconds <= 41, `a bounded wait, got ${seconds}`)
    return true
  })
})

test('recognize reports a provider error delivered with HTTP 200', async () => {
  stubFetch(async () => new Response('{"error":{"message":"unreadable page"}}', { status: 200 }))
  await assert.rejects(recognize(request()), (error) => {
    assert.ok(error instanceof OcrError)
    assert.match(error.message, /unreadable page/u)
    return true
  })
})

test('recognize stops when the caller already cancelled', async () => {
  const controller = new AbortController()
  controller.abort()
  const calls = stubFetch(async () => new Response(JSON.stringify(PAYLOAD), { status: 200 }))
  await assert.rejects(recognize(request(), controller.signal), OcrError)
  assert.equal(calls.length, 0, 'a cancelled call sends nothing')
})
