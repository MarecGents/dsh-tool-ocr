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
      billingLabel: 'Credential source',
      billingHint: 'auto follows the conversation, account uses the signed-in DeepSeek account, api-key uses the stored key below.',
      billingAuto: 'Automatic',
      billingAccount: 'Signed-in DeepSeek account',
      billingApiKey: 'DeepSeek API key',
      baseURLLabel: 'Endpoint base',
      baseURLHint: 'Leave empty for the official DeepSeek endpoint; set it together with the key reference for a custom endpoint.',
      apiKeyEnvLabel: 'API key reference',
      apiKeyEnvHint: 'Name of the stored key, for example DEEPSEEK_API_KEY; leave empty to fall back to the official key.',
      outputSection: 'Pages and output',
      purposeLabel: 'Default purpose',
      purposeHint: 'text_recognition or rich_layout_recognition.',
      maxPagesLabel: 'Maximum pages returned',
      maxPagesHint: 'Upper bound on the pages one ocr call returns.',
      maxOutputCharsLabel: 'Maximum output characters',
      maxOutputCharsHint: 'Cap on the page text one ocr call returns.',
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
      billingLabel: '凭据来源',
      billingHint: 'auto 跟随会话；account 用已登录的 DeepSeek 账号；api-key 用下面填写的密钥引用。',
      billingAuto: '自动',
      billingAccount: '已登录的 DeepSeek 账号',
      billingApiKey: 'DeepSeek API Key',
      baseURLLabel: '端点基址',
      baseURLHint: '留空表示官方 DeepSeek 端点；自定义端点时与密钥引用一起填写。',
      apiKeyEnvLabel: 'API key 引用',
      apiKeyEnvHint: '密钥在凭据库中的引用名，例如 DEEPSEEK_API_KEY；留空则回落到官方密钥。',
      outputSection: '页数与输出',
      purposeLabel: '默认 purpose',
      purposeHint: 'text_recognition 或 rich_layout_recognition。',
      maxPagesLabel: '最多返回页数',
      maxPagesHint: '一次 ocr 调用返回的页数上限。',
      maxOutputCharsLabel: '最多输出字符',
      maxOutputCharsHint: '一次 ocr 调用返回的页文本字符上限。',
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
      { id: 'auto', label: 'billingAuto' },
      { id: 'account', label: 'billingAccount' },
      { id: 'api-key', label: 'billingApiKey' },
    ]

    /** Fields this section edits: name, label key, hint key, numeric. */
    const FIELDS = [
      ['baseURL', 'baseURLLabel', 'baseURLHint', false],
      ['apiKeyEnv', 'apiKeyEnvLabel', 'apiKeyEnvHint', false],
      ['purpose', 'purposeLabel', 'purposeHint', false],
      ['maxPages', 'maxPagesLabel', 'maxPagesHint', true],
      ['maxOutputChars', 'maxOutputCharsLabel', 'maxOutputCharsHint', true],
    ]

    /** Which section each field belongs to. */
    const SECTION_OF = { baseURL: 'credentialSection', apiKeyEnv: 'credentialSection' }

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
      // `billing` has its own dropdown, so it is not in FIELDS, but the section
      // still reads it here; projecting only FIELDS would leave it undefined.
      const FIELD_NAMES = ['billing', ...FIELDS.map(([name]) => name)]
      const store = form.bind(() => ({
        shell: form.shell(),
        fields: Object.fromEntries(FIELD_NAMES.map(name => [name, form.field(name)])),
      }))

      /** A dropdown matching the built-in provider menus: a trigger plus a portal list. */
      function BillingMenu({ value, disabled, onSelect, t }) {
        const [open, setOpen] = React.useState(false)
        const shown = open && !disabled
        const current = BILLINGS.find(entry => entry.id === value) ?? BILLINGS[0]
        const anchor = React.createElement('button', {
          type: 'button',
          disabled,
          'aria-haspopup': 'menu',
          'aria-expanded': shown,
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%',
            padding: '6px 10px', borderRadius: '8px', border: '1px solid rgba(128,128,128,0.35)',
            background: 'transparent', color: 'inherit', font: 'inherit',
            cursor: disabled ? 'default' : 'pointer', textAlign: 'left',
          },
          onClick: () => setOpen(previous => !previous),
        }, React.createElement('span', null, t(current.label)), React.createElement(IconChevronDownOutlineRegular, null))
        return React.createElement(Menu, {
          open: shown,
          onClose: () => setOpen(false),
          items: BILLINGS.map(entry => ({ id: entry.id, label: t(entry.label) })),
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

      /** The credential-source control: label, dropdown, and explanation. */
      const billingBlock = (snapshot, shell, t) => React.createElement('div', { key: 'billing' },
        React.createElement('div', { style: { fontSize: '13px', fontWeight: 600, margin: '8px 0 4px' } }, t('billingLabel')),
        React.createElement(BillingMenu, {
          value: snapshot.fields.billing?.text || 'auto',
          disabled: !shell.writable,
          onSelect: id => form.actions().edit('billing', id),
          t,
        }),
        React.createElement('div', { style: { fontSize: '12px', opacity: 0.6, margin: '4px 0 12px' } }, t('billingHint')))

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
        const children = []
        let section
        for (const field of FIELDS) {
          const owner = SECTION_OF[field[0]] ?? 'outputSection'
          if (owner !== section) {
            section = owner
            children.push(React.createElement('h3', {
              key: `section-${owner}`,
              style: { margin: '16px 0 6px', fontSize: '13px', fontWeight: 600, opacity: 0.65 },
            }, t(owner)))
            if (owner === 'credentialSection') children.push(billingBlock(snapshot, shell, t))
          }
          children.push(control(field, snapshot.fields, !shell.writable, t))
        }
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
