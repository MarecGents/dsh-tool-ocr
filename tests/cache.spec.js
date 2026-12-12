/**
 * The per-plugin result store: what a second call on the same document reads
 * instead of uploading and paying for it again.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createOcrCache, ocrCacheKey } from '../src/cache.js'

/** A decoded result whose pages carry `chars` characters each. */
function result(chars, pages = 1) {
  return {
    id: 'ocr-1',
    purpose: 'text_recognition',
    pageCount: pages,
    pages: Array.from({ length: pages }, (_unused, index) => ({ index, text: 'x'.repeat(chars), finishReason: 'stop' })),
    truncated: false,
  }
}

test('a stored result comes back, and an unknown key does not', () => {
  const cache = createOcrCache()
  const stored = result(10)
  cache.set('a', stored)
  assert.equal(cache.get('a'), stored)
  assert.equal(cache.get('b'), undefined)
  assert.equal(cache.size, 1)
})

test('the least recently used entry leaves first', () => {
  const cache = createOcrCache({ maxEntries: 2 })
  cache.set('a', result(1))
  cache.set('b', result(1))
  cache.get('a')
  cache.set('c', result(1))
  assert.equal(cache.get('b'), undefined, 'the untouched entry left')
  assert.notEqual(cache.get('a'), undefined)
  assert.notEqual(cache.get('c'), undefined)
})

test('storing the same key again does not count its characters twice', () => {
  const cache = createOcrCache()
  cache.set('a', result(100))
  cache.set('a', result(100))
  assert.equal(cache.heldChars, 100)
  assert.equal(cache.size, 1)
})

test('the character budget evicts rather than growing without bound', () => {
  const cache = createOcrCache({ maxEntries: 10, maxChars: 250 })
  cache.set('a', result(100))
  cache.set('b', result(100))
  cache.set('c', result(100))
  assert.ok(cache.heldChars <= 250, `held ${cache.heldChars}`)
  assert.equal(cache.get('a'), undefined, 'the oldest entry left to fit the budget')
})

test('a result larger than the whole budget is not kept', () => {
  const cache = createOcrCache({ maxChars: 50 })
  cache.set('a', result(100))
  assert.equal(cache.size, 0)
  assert.equal(cache.heldChars, 0)
})

test('a file identity separates the purpose and the bytes', () => {
  assert.notEqual(ocrCacheKey('a.pdf', 'text_recognition', 'd1'), ocrCacheKey('a.pdf', 'rich_layout_recognition', 'd1'))
  assert.notEqual(ocrCacheKey('a.pdf', 'text_recognition', 'd1'), ocrCacheKey('a.pdf', 'text_recognition', 'd2'))
  assert.notEqual(ocrCacheKey('a.pdf', 'text_recognition', 'd1'), ocrCacheKey('b.pdf', 'text_recognition', 'd1'))
  assert.equal(ocrCacheKey('a.pdf', 'text_recognition', 'd1'), ocrCacheKey('a.pdf', 'text_recognition', 'd1'))
})
