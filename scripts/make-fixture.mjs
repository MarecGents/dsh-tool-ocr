/**
 * Write a small, deterministic two-page PDF used as the OCR smoke-test fixture.
 * Pure builtins: the cross-reference offsets are computed while assembling, so
 * the file needs no PDF library. Writes inside this package only.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = join(ROOT, 'tests', 'fixtures', 'two-pages.pdf')

/** Escape the three characters a PDF literal string reserves. */
const literal = text => text.replace(/([()\\])/gu, '\\$1')

/** One page's content stream: a heading and a line naming the page. */
const contentOf = (heading, line) =>
  `BT /F1 26 Tf 72 760 Td (${literal(heading)}) Tj 0 -44 Td /F1 18 Tf (${literal(line)}) Tj ET`

const streams = [
  contentOf('DeepSeek OCR smoke test', 'Page 1 of 2 - the quick brown fox jumps over the lazy dog.'),
  contentOf('Second page', 'Page 2 of 2 - 0123456789 and a final sentence.'),
]

const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R >> >> /Contents 4 0 R >>',
  `<< /Length ${streams[0].length} >>\nstream\n${streams[0]}\nendstream`,
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>',
  `<< /Length ${streams[1].length} >>\nstream\n${streams[1]}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
]

let pdf = '%PDF-1.4\n'
const offsets = []
objects.forEach((body, index) => {
  offsets.push(pdf.length)
  pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
})
const xrefOffset = pdf.length
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`

await mkdir(dirname(OUTPUT), { recursive: true })
await writeFile(OUTPUT, pdf, 'latin1')
process.stdout.write(`make-fixture: wrote ${pdf.length} bytes to ${OUTPUT}\n`)
