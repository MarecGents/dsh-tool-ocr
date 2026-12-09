/**
 * Account smoke test for the DeepSeek OCR endpoint.
 *
 * It reproduces exactly what this plugin sends — `multipart/form-data` with
 * `purpose` and `file` — and authenticates the way the mounted DeepSeek account
 * does, with the `x-dsh-auth-token` header read from the harness credentials
 * document. The token is never printed, logged, or written anywhere.
 *
 * It sends nothing unless `--send` is passed, so a dry run states the endpoint,
 * method, fields, and byte count first.
 *
 *   node scripts/account-smoke.mjs                      # dry run
 *   node scripts/account-smoke.mjs --send               # one POST
 *   node scripts/account-smoke.mjs --send --file x.pdf  # another file
 */

import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULTS = {
  endpoint: 'https://api.deepseek.com/v1/tools/ocr',
  purpose: 'text_recognition',
  file: join(ROOT, 'tests', 'fixtures', 'two-pages.pdf'),
  timeoutMs: 200_000,
}

/** Read `--name value` pairs and the `--send` switch. */
function parseArgs(argv) {
  const options = { send: false }
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index]
    if (flag === '--send') { options.send = true; continue }
    const name = /^--([a-z][a-z-]*)$/u.exec(flag)?.[1]
    if (name === undefined) throw new Error(`unknown argument ${JSON.stringify(flag)}`)
    const value = argv[++index]
    if (value === undefined) throw new Error(`--${name} needs a value`)
    options[name] = value
  }
  return options
}

/**
 * Read the signed-in account token out of the harness credentials document.
 * The document is a small, fixed YAML shape, so this walks its indentation
 * instead of parsing arbitrary YAML: the token is the `token` key under the
 * `deepseek-account-platform/default` record's `payload`.
 * @param text - the `.credentials.yaml` document.
 * @returns the token, or undefined when the document holds no account record.
 */
function accountToken(text) {
  const lines = text.split(/\r?\n/u)
  let inRecords = false
  let recordIndent
  let inRecord = false
  let inPayload = false
  for (const line of lines) {
    if (line.trim().length === 0 || line.trimStart().startsWith('#')) continue
    const indent = line.length - line.trimStart().length
    const key = /^\s*([A-Za-z0-9_./-]+):(?:\s+(.*))?$/u.exec(line)
    if (key === null) continue
    if (indent === 0) {
      inRecords = key[1] === 'records'
      inRecord = false
      inPayload = false
      continue
    }
    if (!inRecords) continue
    if (recordIndent === undefined || indent === recordIndent) {
      recordIndent = indent
      inRecord = key[1] === 'deepseek-account-platform/default'
      inPayload = false
      continue
    }
    if (!inRecord) continue
    if (indent === recordIndent + 2) {
      inPayload = key[1] === 'payload'
      continue
    }
    if (inPayload && key[1] === 'token') {
      const raw = (key[2] ?? '').trim()
      return raw.replace(/^(['"])(.*)\1$/u, '$2')
    }
  }
  return undefined
}

/** Read a text file, or an empty string when it does not exist. */
async function readTextOrEmpty(filename) {
  try { return await readFile(filename, 'utf8') }
  catch { return '' }
}

try {
  const options = { ...DEFAULTS, ...parseArgs(process.argv.slice(2)) }
  const file = resolve(options.file)
  const info = await stat(file)
  if (!info.isFile()) throw new Error(`${file} is not a regular file`)
  const credentials = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), '.credentials.yaml')
  const token = accountToken(await readTextOrEmpty(credentials))
  const bytes = options.send ? await readFile(file) : undefined

  process.stdout.write(`endpoint   ${options.endpoint}\n`)
  process.stdout.write(`method     POST multipart/form-data\n`)
  process.stdout.write(`fields     purpose=${options.purpose}, file=${basename(file)}\n`)
  process.stdout.write(`file       ${file} (${info.size} bytes)\n`)
  process.stdout.write(`credential ${token === undefined ? 'none found' : 'DeepSeek account token found'}\n`)
  if (!options.send) {
    process.stdout.write('dry run: nothing was sent. Pass --send to make this one request.\n')
    process.exit(0)
  }
  if (token === undefined) throw new Error(`no DeepSeek account token in ${credentials}`)
  if (info.size > 100 * 1024 * 1024) throw new Error('the OCR limit is 100 MiB per file')

  const form = new FormData()
  form.set('purpose', options.purpose)
  form.set('file', new Blob([bytes], { type: 'application/octet-stream' }), basename(file))
  const started = Date.now()
  const response = await fetch(options.endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { 'x-dsh-auth-token': token, accept: 'application/json', 'user-agent': 'dsh-tool-ocr/0.1.0' },
    body: form,
    signal: AbortSignal.timeout(Number(options.timeoutMs)),
  })
  const elapsed = Date.now() - started
  const payload = await response.json().catch(() => undefined)
  if (!response.ok) {
    const detail = payload?.error?.message ?? payload?.message ?? 'no message'
    process.stderr.write(`HTTP ${response.status} after ${elapsed} ms: ${detail}\n`)
    process.exit(1)
  }
  if (payload?.error !== undefined) {
    process.stderr.write(`HTTP 200 with an error body after ${elapsed} ms: ${payload.error.message}\n`)
    process.exit(1)
  }
  process.stdout.write(`status     HTTP ${response.status} in ${elapsed} ms\n`)
  process.stdout.write(`id         ${payload.id}\n`)
  process.stdout.write(`purpose    ${payload.purpose}\n`)
  process.stdout.write(`pages      ${payload.page_count}\n`)
  for (const page of payload.pages ?? []) {
    const preview = page.text.replace(/\s+/gu, ' ').slice(0, 70)
    process.stdout.write(`  [${page.index}] ${page.finish_reason}: ${JSON.stringify(preview)}\n`)
  }
  process.stdout.write(`usage      ${payload.usage?.total_tokens ?? '?'} tokens\n`)
} catch (error) {
  process.stderr.write(`account-smoke: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
}
