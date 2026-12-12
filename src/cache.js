/**
 * The recognized text of the documents this session already uploaded. The
 * service bills every page of every request, and a page selection is applied
 * after the response arrives, so a second call on the same document would pay
 * for the whole document again. The store keeps the complete result and lets a
 * later call re-bound it locally.
 *
 * Entries are keyed by the file's bytes rather than by its path: the same file
 * saved twice is recognized once, and an edited file is recognized again.
 * @module dsh-tool-ocr/cache
 */

/** Documents kept at once; a session rarely reads more in one conversation. */
const MAX_ENTRIES = 4

/** Total recognized text kept, which bounds what the store can hold. */
const MAX_CHARS = 16 * 1024 * 1024

/**
 * Identity of one recognition: the file the bytes came from, the purpose they
 * were recognized with, and the bytes themselves. The path is part of the key
 * only so the diagnostics can name the file; two identical uploads still share
 * one entry when the path matches.
 * @param path - the resolved file path.
 * @param purpose - the recognition purpose.
 * @param digest - the file's content digest.
 * @returns the cache key.
 */
export function ocrCacheKey(path, purpose, digest) {
  return `${path}\u0000${purpose}\u0000${digest}`
}

/**
 * Create the per-plugin result store.
 * @param options - the entry and character budgets.
 * @returns a store with `get` and `set`, least recently used first to leave.
 */
export function createOcrCache({ maxEntries = MAX_ENTRIES, maxChars = MAX_CHARS } = {}) {
  /** Key to the stored result and the characters it occupies, in use order. */
  const entries = new Map()
  let chars = 0

  const measure = result => result.pages.reduce((sum, page) => sum + page.text.length, 0)

  return {
    /**
     * @param key - the recognition identity.
     * @returns the stored result, marked as most recently used, or undefined.
     */
    get(key) {
      const hit = entries.get(key)
      if (hit === undefined) return undefined
      entries.delete(key)
      entries.set(key, hit)
      return hit.result
    },

    /**
     * Store one result, evicting the least recently used entries while the
     * budgets are exceeded. A result larger than the whole budget is not kept:
     * it would evict everything and never be read twice.
     * @param key - the recognition identity.
     * @param result - the complete decoded result.
     */
    set(key, result) {
      const previous = entries.get(key)
      if (previous !== undefined) {
        entries.delete(key)
        chars -= previous.chars
      }
      const size = measure(result)
      if (size > maxChars) return
      entries.set(key, { result, chars: size })
      chars += size
      while (entries.size > 1 && (entries.size > maxEntries || chars > maxChars)) {
        const oldest = entries.keys().next().value
        chars -= entries.get(oldest).chars
        entries.delete(oldest)
      }
    },

    /** Entries currently held. */
    get size() {
      return entries.size
    },

    /** Recognized characters currently held. */
    get heldChars() {
      return chars
    },
  }
}
