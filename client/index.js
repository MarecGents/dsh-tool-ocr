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
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'tool-ocr: dictionaries')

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
