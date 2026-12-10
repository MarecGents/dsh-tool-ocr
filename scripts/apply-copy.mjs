/**
 * Applies the plugin's formal name and description to every locale file, and
 * the English description to package.json.
 *
 * Name: 文档文字识别 / Document Text Recognition — a capability name in the same
 * family as the built-in 网页搜索与获取 (Web Search and Fetch).
 * Both descriptions quote the official endpoint and the official one-line scope.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const COPY = {
  zh: [
    '文档文字识别',
    '调用 DeepSeek 官方 OCR 接口（POST /v1/tools/ocr），逐页识别 PDF、Word、PowerPoint 文档与图片中的文字。',
  ],
  en: [
    'Document Text Recognition',
    'Recognize the text of PDF, Word, PowerPoint documents and images page by page through the official DeepSeek OCR API (POST /v1/tools/ocr).',
  ],
  ja: [
    '文書テキスト認識',
    'DeepSeek 公式 OCR API（POST /v1/tools/ocr）で、PDF・Word・PowerPoint 文書と画像の文字をページごとに認識します。',
  ],
  de: [
    'Dokumenttexterkennung',
    'Erkennt Text in PDF-, Word- und PowerPoint-Dokumenten sowie in Bildern Seite für Seite über die offizielle DeepSeek-OCR-API (POST /v1/tools/ocr).',
  ],
  fr: [
    'Reconnaissance de texte de documents',
    "Reconnaît le texte des documents PDF, Word, PowerPoint et des images page par page via l'API OCR officielle DeepSeek (POST /v1/tools/ocr).",
  ],
  es: [
    'Reconocimiento de texto de documentos',
    'Reconoce el texto de documentos PDF, Word, PowerPoint e imágenes página por página mediante la API OCR oficial de DeepSeek (POST /v1/tools/ocr).',
  ],
  pt: [
    'Reconhecimento de texto de documentos',
    'Reconhece o texto de documentos PDF, Word, PowerPoint e imagens página a página pela API OCR oficial da DeepSeek (POST /v1/tools/ocr).',
  ],
  ru: [
    'Распознавание текста документов',
    'Распознаёт текст в документах PDF, Word, PowerPoint и изображениях постранично через официальный OCR API DeepSeek (POST /v1/tools/ocr).',
  ],
}

for (const [lang, [title, description]] of Object.entries(COPY)) {
  const path = `locale/${lang}.json`
  const doc = JSON.parse(readFileSync(path, 'utf8'))
  doc.meta.title = title
  doc.meta.description = description
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`)
  console.log(`${lang}: ${title}`)
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
pkg.description = COPY.en[1]
writeFileSync('package.json', `${JSON.stringify(pkg, null, 2)}\n`)
console.log('package.json description updated')
