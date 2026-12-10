/**
 * Resolve hook for the offline suite: the transport module imports the Host's
 * `HarnessError`, which no test process has installed. This maps that one
 * specifier to an inline stub with the same observable shape — a message, a
 * `code`, and an optional `cause` — so the wire format can be tested without a
 * DSH runtime.
 */
const HARNESS_ERROR_STUB = 'data:text/javascript,'
  + encodeURIComponent('export class HarnessError extends Error {'
    + ' constructor(message, code, options) { super(message, options); this.name = "HarnessError"; this.code = code } }')

/**
 * @param specifier - the specifier the importing module asked for.
 * @param context - the importer and import attributes.
 * @param next - the default resolver.
 * @returns the stub for the Host package, and the default answer otherwise.
 */
export async function resolve(specifier, context, next) {
  if (specifier === '@deepseek-ai/dsh-llm') return { url: HARNESS_ERROR_STUB, shortCircuit: true }
  return next(specifier, context)
}
