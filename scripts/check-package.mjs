/**
 * Offline manifest check: every path the package declares must exist, every
 * locale must carry the display fields, and the detail document must hold
 * exactly one image line. Reads the package directory only; no network.
 */

import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ICON_LIMIT = 256 * 1024
const DETAIL_IMAGE_LIMIT = 5 * 1024 * 1024
const LOCALES = ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh']

/** @type {string[]} */
const failures = []
const fail = message => { failures.push(message) }

const manifest = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))

// Every exported and packaged path resolves.
for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
  if (subpath.includes('*')) continue
  await expect(join(ROOT, target), `exports["${subpath}"]`)
}
for (const pattern of manifest.files ?? []) {
  if (pattern.includes('*')) continue
  await expect(join(ROOT, pattern), `files entry ${JSON.stringify(pattern)}`)
}

// The bundle declares its patch, and the patch names this package.
const patch = manifest.dsh?.bundle?.patch
if (patch !== manifest.dsh?.bundle?.patch || typeof patch !== 'string') {
  fail('package.json dsh.bundle.patch must be a string')
} else {
  const text = await readFile(join(ROOT, patch), 'utf8')
  if (!text.includes(`name: ${manifest.name}`)) fail(`${patch} does not insert a row named ${manifest.name}`)
}

// Each locale carries a title, a description, and an existing detail document.
for (const locale of LOCALES) {
  const path = join(ROOT, 'locale', `${locale}.json`)
  let parsed
  try { parsed = JSON.parse(await readFile(path, 'utf8')) }
  catch (error) { fail(`locale/${locale}.json: ${error.message}`); continue }
  const meta = parsed.meta ?? {}
  if (typeof meta.title !== 'string' || meta.title.length === 0) fail(`locale/${locale}.json: meta.title missing`)
  if (typeof meta.description !== 'string' || meta.description.length === 0) {
    fail(`locale/${locale}.json: meta.description missing`)
  }
  if (typeof meta.detail === 'string') {
    const document = join(ROOT, meta.detail)
    if (!await exists(document)) fail(`locale/${locale}.json: meta.detail ${meta.detail} does not exist`)
    else {
      const text = await readFile(document, 'utf8')
      const images = text.split('\n').filter(line => /^!\[[^\]]+\]\([^)]+\)$/u.test(line.trim()))
      if (images.length !== 1) fail(`${meta.detail}: expected exactly one image line, found ${images.length}`)
      const source = /^!\[[^\]]+\]\(([^)]+)\)$/u.exec(images[0]?.trim() ?? '')?.[1]
      if (source !== undefined) await expect(join(dirname(document), source), `${meta.detail} image`)
    }
  }
}

// The icon is a small, valid-looking SVG.
const icon = join(ROOT, manifest.exports?.['./icon'] ?? 'icon.svg')
if (await exists(icon)) {
  const bytes = await stat(icon)
  if (bytes.size > ICON_LIMIT) fail(`icon is ${bytes.size} bytes, above the ${ICON_LIMIT} byte limit`)
  const text = await readFile(icon, 'utf8')
  if (!/^<svg[\s>]/u.test(text.trim())) fail('icon.svg does not start with an <svg> element')
} else {
  fail('icon.svg is missing')
}

// The detail image is a text-free SVG of the documented size.
const preview = join(ROOT, 'docs', 'preview.svg')
if (await exists(preview)) {
  const bytes = await stat(preview)
  if (bytes.size > DETAIL_IMAGE_LIMIT) fail(`docs/preview.svg is ${bytes.size} bytes, above the detail image limit`)
  const text = await readFile(preview, 'utf8')
  if (/<text[\s>]/u.test(text)) fail('docs/preview.svg contains <text>, which the detail page rejects')
  if (/<script[\s>]|<foreignObject[\s>]/u.test(text)) fail('docs/preview.svg contains a script or foreignObject')
  if (!/width="640" height="300" viewBox="0 0 640 300"/u.test(text)) fail('docs/preview.svg is not 640x300')
} else {
  fail('docs/preview.svg is missing')
}

if (failures.length > 0) {
  process.stderr.write(`check-package: ${failures.length} problem(s)\n`)
  for (const failure of failures) process.stderr.write(`  - ${failure}\n`)
  process.exitCode = 1
} else {
  process.stdout.write(`check-package: ${manifest.name}@${manifest.version} is consistent\n`)
}

/** Record whether one declared path exists. */
async function expect(path, label) {
  if (!await exists(path)) fail(`${label} points at a missing path: ${relative(ROOT, path)}`)
}

/** Whether a path exists, whatever its type. */
async function exists(path) {
  try { await readdir(dirname(path)); await stat(path); return true }
  catch { return false }
}
