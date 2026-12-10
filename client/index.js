/**
 * The OCR configuration section, browser half.
 *
 * It registers into the Plugins page's native `plugins.bundle.config` slot,
 * keyed by this package name, so it renders on the plugin card between the
 * description and the component rows — where `dsh-context` and the plugin
 * market put theirs. The section drives its own form over this plugin's row
 * configuration (`ctx.configForms.get('tool-ocr')`), because a bundle that
 * declares no bundle-level configuration is handed no `form` prop.
 */

window.__ModuleLoader__.load({
  id: '@marecgents/dsh-tool-ocr',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const {
      Menu, IconChevronDownOutlineRegular, SettingsForm, SettingsValueField, SettingsFormModel,
      settingsTextField, settingsNumberField,
    } = require('@deepseek-ai/dsh-client-ui-primitives')

    /** Dictionary namespace owned by this section. */
    const NS = 'settings.toolOcr'

    /** The bundle page this section is keyed by: the bundle's package name. */
    const BUNDLE_KEY = '@marecgents/dsh-tool-ocr'

    const en = {
      credentialSection: 'Credential',
      billingLabel: 'Billing',
      billingHint: 'Automatic picks by the conversation\'s model route: the account route uses the signed-in account, the API-key route uses the API key, and other models prefer the API key and fall back to the signed-in account. OCR is billed per page — a tool fee on top of model tokens — to the chosen source.',
      billingAuto: 'Automatic',
      billingAccount: 'Signed-in DeepSeek account',
      billingApiKey: 'DeepSeek API key',
      baseURLLabel: 'Endpoint base',
      baseURLHint: 'Leave empty for the official endpoint https://api.deepseek.com; a value supplies the origin only, because the path is fixed at /v1/tools/ocr.',
      apiKeyEnvLabel: 'API key reference',
      apiKeyEnvHint: 'Name of the stored key, for example DEEPSEEK_API_KEY; leave empty to fall back to the official key.',
      outputSection: 'Pages and output',
      purposeLabel: 'Recognition mode (purpose)',
      purposeHint: 'text_recognition extracts text directly from a picture-free Word or PowerPoint file and recognizes every other file page by page; rich_layout_recognition recognizes every page of every file.',
      purposeText: 'text_recognition (text extraction)',
      purposeRich: 'rich_layout_recognition (page by page)',
      maxPagesLabel: 'Maximum pages returned',
      maxPagesHint: 'The official limit is 1,000 pages per request; this caps how many pages one call returns here.',
      maxOutputCharsLabel: 'Maximum output characters',
      maxOutputCharsHint: 'Cap on the page text one call returns here, to bound context use; the official API sets no such limit.',
      overridden: 'Overridden',
      reset: 'Reset',
      invalid: 'Invalid value',
      save: 'Save',
      saving: 'Saving…',
      saveFailed: 'Save failed',
      readOnly: 'Read-only',
      unavailable: 'This configuration is not available',
    }

    const zh = {
      credentialSection: '凭据',
      billingLabel: '计费方式',
      billingHint: '自动：按当前会话的模型路由选择——账号路由用已登录的 DeepSeek 账号，API Key 路由用 API Key，其他模型优先 API Key、回落到已登录账号。OCR 按页计费（工具费，另计模型 token），由所选来源支付。',
      billingAuto: '自动',
      billingAccount: '已登录的 DeepSeek 账号',
      billingApiKey: 'DeepSeek API Key',
      baseURLLabel: '端点基址',
      baseURLHint: '留空即为官方端点 https://api.deepseek.com；填写时只需 origin，路径固定为 /v1/tools/ocr。',
      apiKeyEnvLabel: 'API Key 引用',
      apiKeyEnvHint: '凭据库中的密钥引用名，例如 DEEPSEEK_API_KEY；留空回落到官方密钥。',
      outputSection: '页数与输出',
      purposeLabel: '识别方式（purpose）',
      purposeHint: 'text_recognition：不含图片的 Word、PowerPoint 直接提取文字，其他文件逐页识别；rich_layout_recognition：所有文件都逐页识别。',
      purposeText: 'text_recognition（文字提取）',
      purposeRich: 'rich_layout_recognition（逐页识别）',
      maxPagesLabel: '最多返回页数',
      maxPagesHint: '官方单次上限 1,000 页；此处限制本插件一次返回的页数。',
      maxOutputCharsLabel: '最多输出字符',
      maxOutputCharsHint: '本插件对一次返回页文本的字符上限，用于控制上下文占用；官方接口无此限制。',
      overridden: '已覆盖',
      reset: '重置',
      invalid: '值无效',
      save: '保存',
      saving: '保存中…',
      saveFailed: '保存失败',
      readOnly: '只读',
      unavailable: '该配置当前不可用',
    }

    /** Japanese copy, following the official-purpose wording. */
    const ja = {
      credentialSection: '認証情報',
      billingLabel: '課金方法',
      billingHint: '自動：現在の会話のモデルルートで選択します。アカウントルートはログイン中のアカウント、API キールートは API キーを使い、それ以外のモデルは API キーを優先し、なければログイン中のアカウントを使います。OCR はページ単位で課金され（ツール料金。モデルのトークン料金とは別）、選択した認証情報に請求されます。',
      billingAuto: '自動',
      billingAccount: 'ログイン中の DeepSeek アカウント',
      billingApiKey: 'DeepSeek API キー',
      baseURLLabel: 'エンドポイントのベース',
      baseURLHint: '空欄なら公式エンドポイント https://api.deepseek.com を使います。指定するのは origin のみで、パスは /v1/tools/ocr 固定です。',
      apiKeyEnvLabel: 'API キーの参照名',
      apiKeyEnvHint: '資格情報ストア内のキー参照名（例：DEEPSEEK_API_KEY）。空欄なら公式キーを使います。',
      outputSection: 'ページ数と出力',
      purposeLabel: '認識モード（purpose）',
      purposeHint: 'text_recognition：画像を含まない Word／PowerPoint はテキストを直接抽出し、その他のファイルは 1 ページずつ認識します。rich_layout_recognition：すべてのファイルを 1 ページずつ認識します。',
      purposeText: 'text_recognition（テキスト抽出）',
      purposeRich: 'rich_layout_recognition（ページ単位）',
      maxPagesLabel: '返す最大ページ数',
      maxPagesHint: '公式の 1 回あたり上限は 1,000 ページです。ここではこのプラグインが 1 回に返すページ数を制限します。',
      maxOutputCharsLabel: '最大出力文字数',
      maxOutputCharsHint: 'このプラグインが 1 回に返すページ本文の文字数上限で、コンテキスト使用量を抑えるためのものです。公式 API にはこの制限はありません。',
      overridden: '上書き済み',
      reset: 'リセット',
      invalid: '無効な値',
      save: '保存',
      saving: '保存中…',
      saveFailed: '保存に失敗しました',
      readOnly: '読み取り専用',
      unavailable: 'この設定は利用できません',
    }

    /** German copy. */
    const de = {
      credentialSection: 'Anmeldedaten',
      billingLabel: 'Abrechnung',
      billingHint: 'Automatisch wählt nach der Modellroute der Unterhaltung: die Konto-Route nutzt das angemeldete Konto, die API-Key-Route den API-Key, andere Modelle bevorzugen den API-Key und fallen auf das angemeldete Konto zurück. OCR wird pro Seite abgerechnet — eine Werkzeuggebühr zusätzlich zu den Modell-Tokens — und dem gewählten Zugang belastet.',
      billingAuto: 'Automatisch',
      billingAccount: 'Angemeldetes DeepSeek-Konto',
      billingApiKey: 'DeepSeek-API-Key',
      baseURLLabel: 'Endpunkt-Basis',
      baseURLHint: 'Leer lassen für den offiziellen Endpunkt https://api.deepseek.com; ein Wert liefert nur den Origin, der Pfad ist fest auf /v1/tools/ocr.',
      apiKeyEnvLabel: 'API-Key-Referenz',
      apiKeyEnvHint: 'Name des gespeicherten Schlüssels, zum Beispiel DEEPSEEK_API_KEY; leer lassen, um den offiziellen Schlüssel zu nutzen.',
      outputSection: 'Seiten und Ausgabe',
      purposeLabel: 'Erkennungsmodus (purpose)',
      purposeHint: 'text_recognition extrahiert Text direkt aus einer bildfreien Word- oder PowerPoint-Datei und erkennt jede andere Datei Seite für Seite; rich_layout_recognition erkennt jede Seite jeder Datei.',
      purposeText: 'text_recognition (Textextraktion)',
      purposeRich: 'rich_layout_recognition (Seite für Seite)',
      maxPagesLabel: 'Maximal zurückgegebene Seiten',
      maxPagesHint: 'Das offizielle Limit sind 1.000 Seiten pro Anfrage; dieser Wert begrenzt, wie viele Seiten ein Aufruf hier zurückgibt.',
      maxOutputCharsLabel: 'Maximale Ausgabezeichen',
      maxOutputCharsHint: 'Obergrenze für den Seitentext eines Aufrufs hier, um den Kontextverbrauch zu begrenzen; die offizielle API setzt kein solches Limit.',
      overridden: 'Überschrieben',
      reset: 'Zurücksetzen',
      invalid: 'Ungültiger Wert',
      save: 'Speichern',
      saving: 'Speichern…',
      saveFailed: 'Speichern fehlgeschlagen',
      readOnly: 'Schreibgeschützt',
      unavailable: 'Diese Konfiguration ist nicht verfügbar',
    }

    /** French copy. */
    const fr = {
      credentialSection: 'Identifiants',
      billingLabel: 'Facturation',
      billingHint: 'Automatique choisit selon la route de modèle de la conversation : la route compte utilise le compte connecté, la route clé API utilise la clé API, les autres modèles préfèrent la clé API et reviennent au compte connecté. L\'OCR est facturé à la page — des frais d\'outil en plus des jetons du modèle — à la source choisie.',
      billingAuto: 'Automatique',
      billingAccount: 'Compte DeepSeek connecté',
      billingApiKey: 'Clé API DeepSeek',
      baseURLLabel: 'Base de l\'endpoint',
      baseURLHint: 'Laisser vide pour l\'endpoint officiel https://api.deepseek.com ; une valeur ne fournit que l\'origine, le chemin étant fixé à /v1/tools/ocr.',
      apiKeyEnvLabel: 'Référence de la clé API',
      apiKeyEnvHint: 'Nom de la clé stockée, par exemple DEEPSEEK_API_KEY ; laisser vide pour utiliser la clé officielle.',
      outputSection: 'Pages et sortie',
      purposeLabel: 'Mode de reconnaissance (purpose)',
      purposeHint: 'text_recognition extrait directement le texte d\'un fichier Word ou PowerPoint sans image et reconnaît chaque autre fichier page par page ; rich_layout_recognition reconnaît chaque page de chaque fichier.',
      purposeText: 'text_recognition (extraction de texte)',
      purposeRich: 'rich_layout_recognition (page par page)',
      maxPagesLabel: 'Nombre maximal de pages renvoyées',
      maxPagesHint: 'La limite officielle est de 1 000 pages par requête ; ce réglage borne le nombre de pages qu\'un appel renvoie ici.',
      maxOutputCharsLabel: 'Nombre maximal de caractères',
      maxOutputCharsHint: 'Plafond du texte de page renvoyé par un appel ici, pour borner l\'usage du contexte ; l\'API officielle n\'impose pas une telle limite.',
      overridden: 'Remplacé',
      reset: 'Réinitialiser',
      invalid: 'Valeur invalide',
      save: 'Enregistrer',
      saving: 'Enregistrement…',
      saveFailed: 'Échec de l\'enregistrement',
      readOnly: 'Lecture seule',
      unavailable: 'Cette configuration n\'est pas disponible',
    }

    /** Spanish copy. */
    const es = {
      credentialSection: 'Credenciales',
      billingLabel: 'Facturación',
      billingHint: 'Automático elige según la ruta de modelo de la conversación: la ruta de cuenta usa la cuenta iniciada, la ruta de clave API usa la clave API, y otros modelos prefieren la clave API y recurren a la cuenta iniciada. El OCR se factura por página — una tarifa de herramienta además de los tokens del modelo — a la fuente elegida.',
      billingAuto: 'Automático',
      billingAccount: 'Cuenta de DeepSeek iniciada',
      billingApiKey: 'Clave API de DeepSeek',
      baseURLLabel: 'Base del endpoint',
      baseURLHint: 'Déjalo vacío para el endpoint oficial https://api.deepseek.com; un valor solo aporta el origen, porque la ruta es fija: /v1/tools/ocr.',
      apiKeyEnvLabel: 'Referencia de la clave API',
      apiKeyEnvHint: 'Nombre de la clave almacenada, por ejemplo DEEPSEEK_API_KEY; déjalo vacío para usar la clave oficial.',
      outputSection: 'Páginas y salida',
      purposeLabel: 'Modo de reconocimiento (purpose)',
      purposeHint: 'text_recognition extrae el texto directamente de un archivo Word o PowerPoint sin imágenes y reconoce cada archivo restante página por página; rich_layout_recognition reconoce todas las páginas de todos los archivos.',
      purposeText: 'text_recognition (extracción de texto)',
      purposeRich: 'rich_layout_recognition (página por página)',
      maxPagesLabel: 'Máximo de páginas devueltas',
      maxPagesHint: 'El límite oficial es de 1.000 páginas por solicitud; este ajuste limita cuántas páginas devuelve una llamada aquí.',
      maxOutputCharsLabel: 'Máximo de caracteres de salida',
      maxOutputCharsHint: 'Límite del texto de página que devuelve una llamada aquí, para acotar el uso de contexto; la API oficial no impone ese límite.',
      overridden: 'Reemplazado',
      reset: 'Restablecer',
      invalid: 'Valor no válido',
      save: 'Guardar',
      saving: 'Guardando…',
      saveFailed: 'Error al guardar',
      readOnly: 'Solo lectura',
      unavailable: 'Esta configuración no está disponible',
    }

    /** Portuguese copy. */
    const pt = {
      credentialSection: 'Credenciais',
      billingLabel: 'Cobrança',
      billingHint: 'Automático escolhe pela rota de modelo da conversa: a rota de conta usa a conta conectada, a rota de chave de API usa a chave de API, e outros modelos preferem a chave de API e recorrem à conta conectada. O OCR é cobrado por página — uma taxa de ferramenta além dos tokens do modelo — à origem escolhida.',
      billingAuto: 'Automático',
      billingAccount: 'Conta DeepSeek conectada',
      billingApiKey: 'Chave de API DeepSeek',
      baseURLLabel: 'Base do endpoint',
      baseURLHint: 'Deixe vazio para o endpoint oficial https://api.deepseek.com; um valor fornece apenas a origem, pois o caminho é fixo em /v1/tools/ocr.',
      apiKeyEnvLabel: 'Referência da chave de API',
      apiKeyEnvHint: 'Nome da chave armazenada, por exemplo DEEPSEEK_API_KEY; deixe vazio para usar a chave oficial.',
      outputSection: 'Páginas e saída',
      purposeLabel: 'Modo de reconhecimento (purpose)',
      purposeHint: 'text_recognition extrai o texto diretamente de um arquivo Word ou PowerPoint sem imagens e reconhece cada outro arquivo página a página; rich_layout_recognition reconhece todas as páginas de todos os arquivos.',
      purposeText: 'text_recognition (extração de texto)',
      purposeRich: 'rich_layout_recognition (página a página)',
      maxPagesLabel: 'Máximo de páginas retornadas',
      maxPagesHint: 'O limite oficial é de 1.000 páginas por requisição; este ajuste limita quantas páginas uma chamada retorna aqui.',
      maxOutputCharsLabel: 'Máximo de caracteres de saída',
      maxOutputCharsHint: 'Limite do texto de página que uma chamada retorna aqui, para conter o uso de contexto; a API oficial não impõe esse limite.',
      overridden: 'Substituído',
      reset: 'Redefinir',
      invalid: 'Valor inválido',
      save: 'Salvar',
      saving: 'Salvando…',
      saveFailed: 'Falha ao salvar',
      readOnly: 'Somente leitura',
      unavailable: 'Esta configuração não está disponível',
    }

    /** Russian copy. */
    const ru = {
      credentialSection: 'Учётные данные',
      billingLabel: 'Оплата',
      billingHint: 'Автоматически выбирает по маршруту модели в разговоре: маршрут аккаунта использует выполненный вход, маршрут ключа API — ключ API, остальные модели предпочитают ключ API и откатываются на аккаунт. OCR оплачивается за страницу — плата за инструмент сверх токенов модели — выбранному источнику.',
      billingAuto: 'Автоматически',
      billingAccount: 'Аккаунт DeepSeek со входом',
      billingApiKey: 'Ключ API DeepSeek',
      baseURLLabel: 'База эндпоинта',
      baseURLHint: 'Оставьте пустым для официального эндпоинта https://api.deepseek.com; значение задаёт только origin, путь фиксирован: /v1/tools/ocr.',
      apiKeyEnvLabel: 'Ссылка на ключ API',
      apiKeyEnvHint: 'Имя сохранённого ключа, например DEEPSEEK_API_KEY; оставьте пустым, чтобы использовать официальный ключ.',
      outputSection: 'Страницы и вывод',
      purposeLabel: 'Режим распознавания (purpose)',
      purposeHint: 'text_recognition извлекает текст напрямую из файла Word или PowerPoint без изображений и распознаёт остальные файлы постранично; rich_layout_recognition распознаёт каждую страницу каждого файла.',
      purposeText: 'text_recognition (извлечение текста)',
      purposeRich: 'rich_layout_recognition (постранично)',
      maxPagesLabel: 'Максимум возвращаемых страниц',
      maxPagesHint: 'Официальный предел — 1 000 страниц на запрос; здесь ограничивается, сколько страниц вернёт один вызов.',
      maxOutputCharsLabel: 'Максимум символов вывода',
      maxOutputCharsHint: 'Ограничение текста страниц, который вернёт один вызов, чтобы сдержать расход контекста; официальный API такого предела не задаёт.',
      overridden: 'Переопределено',
      reset: 'Сбросить',
      invalid: 'Недопустимое значение',
      save: 'Сохранить',
      saving: 'Сохранение…',
      saveFailed: 'Не удалось сохранить',
      readOnly: 'Только чтение',
      unavailable: 'Эта конфигурация недоступна',
    }

    /** Client services this section needs. */
    const inject = ['slots', 'locale', 'configForms']

    /** Credential sources in menu order; the official API bills per page, so this picks the payer only. */
    const BILLINGS = [
      { id: 'auto', labelKey: 'billingAuto' },
      { id: 'account', labelKey: 'billingAccount' },
      { id: 'api-key', labelKey: 'billingApiKey' },
    ]

    /** Credential sub-fields, rendered inside the gray panel. */
    const CREDENTIAL_FIELDS = [
      ['baseURL', 'baseURLLabel', 'baseURLHint', false],
      ['apiKeyEnv', 'apiKeyEnvLabel', 'apiKeyEnvHint', false],
    ]

    /** Output sub-fields, rendered inside the second gray panel. */
    const OUTPUT_FIELDS = [
      ['maxPages', 'maxPagesLabel', 'maxPagesHint', true],
      ['maxOutputChars', 'maxOutputCharsLabel', 'maxOutputCharsHint', true],
    ]

    /** Every plain field the form edits. */
    const FIELDS = [...CREDENTIAL_FIELDS, ...OUTPUT_FIELDS]

    /** Names the projection carries: the two dropdowns plus every plain field. */
    const FIELD_NAMES = ['billing', 'purpose', ...FIELDS.map(([name]) => name)]

    /** Purpose values in menu order. */
    const PURPOSES = [
      { id: 'text_recognition', labelKey: 'purposeText' },
      { id: 'rich_layout_recognition', labelKey: 'purposeRich' },
    ]

    /**
     * The built-in settings page's own measurements, copied from
     * `WebSearchCard.module.css`, including the theme variables so the controls
     * follow light and dark mode instead of hard-coded colors.
     */
    const CSS = {
      section: { display: 'flex', flexDirection: 'column' },
      sectionGap: { marginTop: '32px' },
      sectionTitle: {
        margin: 0, fontSize: '14px', fontWeight: 500, lineHeight: '20px', color: 'var(--dsw-alias-label-primary)',
      },
      field: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '8px 0 12px' },
      selector: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        width: '100%', height: '34px', padding: '0 12px',
        border: '0.5px solid var(--dsw-alias-border-l4)', borderRadius: 'var(--dsw-radius-md)',
        background: 'var(--dsw-alias-bg-layer-3)', font: 'inherit', fontSize: '13px', lineHeight: '1.5',
        color: 'var(--dsw-alias-label-primary)', textAlign: 'start',
      },
      selectorLabel: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      chevron: { flex: 'none', color: 'var(--dsw-alias-label-tertiary)' },
      panel: {
        display: 'flex', flexDirection: 'column', padding: '0 16px',
        borderRadius: 'var(--dsw-radius-md)', background: 'var(--dsw-alias-bg-module-platform)',
      },
      panelField: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '12px 0' },
      panelLabel: { fontSize: '13px', fontWeight: 500, lineHeight: '1.5', color: 'var(--dsw-alias-label-primary)' },
      hint: { margin: 0, fontSize: '12px', lineHeight: '1.5', color: 'var(--dsw-alias-label-tertiary)' },
    }

    /**
     * Mount the configuration section on the plugin card.
     * @param ctx - the browser plugin context.
     */
    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, de, fr, es, pt, ru }), 'tool-ocr: dictionaries')

      const scope = ctx.configForms.get('tool-ocr')
      const form = new SettingsFormModel(scope, [
        settingsTextField('billing'),
        settingsTextField('baseURL'),
        settingsTextField('apiKeyEnv'),
        settingsTextField('purpose'),
        settingsNumberField('maxPages'),
        settingsNumberField('maxOutputChars'),
      ])
      ctx.effect(() => () => { form.dispose() }, 'tool-ocr: form subscription')

      // One projection the section reads through React, rebuilt on every form or
      // scope change so a save, a reset, or a Host refresh repaints the controls.
      // `billing` and `purpose` have their own dropdowns, so they are not in
      // FIELDS, but the section reads them here; projecting only FIELDS would
      // leave them undefined and blank the whole card.
      const store = form.bind(() => ({
        shell: form.shell(),
        fields: Object.fromEntries(FIELD_NAMES.map(name => [name, form.field(name)])),
      }))

      /** A dropdown matching the built-in provider menus: a trigger plus a portal list. */
      function SelectMenu({ options, value, disabled, onSelect, t }) {
        const [open, setOpen] = React.useState(false)
        const shown = open && !disabled
        const current = options.find(entry => entry.id === value) ?? options[0]
        const anchor = React.createElement('button', {
          type: 'button',
          disabled,
          'aria-haspopup': 'menu',
          'aria-expanded': shown,
          style: { ...CSS.selector, cursor: disabled ? 'default' : 'pointer' },
          onClick: () => setOpen(previous => !previous),
        },
        React.createElement('span', { style: CSS.selectorLabel }, t(current.labelKey)),
        React.createElement(IconChevronDownOutlineRegular, { style: CSS.chevron }))
        return React.createElement(Menu, {
          open: shown,
          onClose: () => setOpen(false),
          items: options.map(entry => ({ id: entry.id, label: t(entry.labelKey) })),
          selectedId: current.id,
          onSelect: (id) => {
            setOpen(false)
            if (id !== current.id) onSelect(id)
          },
          portal: true,
          autoFocus: true,
          minWidthFromAnchor: true,
          anchor,
        })
      }

      /** One section: a title and its controls, spaced like the built-in page. */
      const section = (key, gap, children) => React.createElement('div', {
        key: `section-${key}`,
        style: gap ? { ...CSS.section, ...CSS.sectionGap } : CSS.section,
      }, ...children)

      /** A section title, in the built-in page's own sizing. */
      const sectionTitle = (key, t) => React.createElement('div', { key: `title-${key}`, style: CSS.sectionTitle }, t(key))

      /** The gray panel a section's settings sit in. */
      const panel = (key, children) => React.createElement('div', { key, style: CSS.panel }, ...children)

      /** A label, its dropdown, and the explanation under it. */
      const selectField = (field, labelKey, hintKey, options, fields, disabled, t, style = CSS.field, withLabel = true) =>
        React.createElement('div', { key: field, style },
          ...(withLabel ? [React.createElement('div', { key: 'label', style: CSS.panelLabel }, t(labelKey))] : []),
          React.createElement(SelectMenu, {
            options,
            value: fields[field]?.text || options[0].id,
            disabled,
            onSelect: id => form.actions().edit(field, id),
            t,
          }),
          React.createElement('div', { key: 'hint', style: CSS.hint }, t(hintKey)))

      /** One field's props from the projected draft. */
      const control = (field, fields, disabled, t) => {
        const [name, labelKey, hintKey, numeric] = field
        const state = fields[name]
        return React.createElement(SettingsValueField, {
          key: name,
          id: `tool-ocr-${name}`,
          label: t(labelKey),
          hint: t(hintKey),
          text: state.text,
          overridden: state.overridden,
          invalid: state.invalid,
          overriddenLabel: t('overridden'),
          resetLabel: t('reset'),
          invalidLabel: t('invalid'),
          disabled,
          onEdit: text => form.actions().edit(name, text),
          onReset: () => form.actions().resetField(name),
        })
      }

      /** The section: the shared frame around this plugin's controls. */
      function ToolOcrConfig() {
        const snapshot = React.useSyncExternalStore(store.subscribe, store.getSnapshot)
        const shell = snapshot.shell
        if (!shell.available) return null
        const disabled = !shell.writable
        const children = [
          section('credential', false, [
            // The section title is the selector's label, as on the built-in page:
            // a separate title above the label would read as two headings.
            sectionTitle('billingLabel', t),
            selectField('billing', null, 'billingHint', BILLINGS, snapshot.fields, disabled, t, CSS.field, false),
            panel('credential-panel', CREDENTIAL_FIELDS.map(field => control(field, snapshot.fields, disabled, t))),
          ]),
          section('output', true, [
            sectionTitle('outputSection', t),
            panel('output-panel', [
              selectField('purpose', 'purposeLabel', 'purposeHint', PURPOSES, snapshot.fields, disabled, t, CSS.panelField),
              ...OUTPUT_FIELDS.map(field => control(field, snapshot.fields, disabled, t)),
            ]),
          ]),
        ]
        return React.createElement(SettingsForm, {
          labels: {
            unavailable: t('unavailable'),
            readOnly: t('readOnly'),
            saveFailed: t('saveFailed'),
            save: t('save'),
            saving: t('saving'),
          },
          state: shell,
          onSave: () => { void form.save() },
          onDiscard: () => form.actions().discard(),
        }, ...children)
      }

      ctx.effect(() => ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: BUNDLE_KEY,
        inject: () => ({}),
      }, ToolOcrConfig)), 'tool-ocr: bundle config')
    }

    exports.NS = NS
    exports.BUNDLE_KEY = BUNDLE_KEY
    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
