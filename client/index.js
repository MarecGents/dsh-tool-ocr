/**
 * The OCR configuration page, browser half.
 *
 * It registers into the Plugins page's native `plugins.bundle.config` slot,
 * keyed by this package name, so the card's own page renders these controls
 * between its description and its rows — the same place `dsh-context` and the
 * plugin market put theirs. The Host hands the entry a `form` — accepted values
 * plus one revision-fenced `mutate` — so this card only stages drafts and
 * submits them; it never reads the file system or a credential.
 *
 * The artifact is the DSH client module format: a factory registered with the
 * page's module loader, resolving React and the UI primitives from the browser
 * module table instead of bundling them.
 */

window.__ModuleLoader__.load({
  id: '@marecgents/dsh-tool-ocr',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const { SettingsForm, SettingsValueField } = require('@deepseek-ai/dsh-client-ui-primitives')

    /** Dictionary namespace owned by this page. */
    const NS = 'settings.toolOcr'

    /** The bundle page this configuration is keyed by: the bundle's package name. */
    const BUNDLE_KEY = '@marecgents/dsh-tool-ocr'

    const en = {
      summary: 'Credential source, default purpose, and the page and character bounds of one ocr call.',
      credentialSection: 'Credential',
      billingLabel: 'Credential source',
      billingHint: 'auto follows the conversation, account uses the signed-in DeepSeek account, api-key uses the stored key below.',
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
      summary: '凭据来源、默认 purpose、以及一次 ocr 调用的页数与字符上限。',
      credentialSection: '凭据',
      billingLabel: '凭据来源',
      billingHint: 'auto 跟随会话；account 用已登录的 DeepSeek 账号；api-key 用下面填写的密钥引用。',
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

    /** Client services this page needs. */
    const inject = ['slots', 'locale']

    /**
     * Fields this page edits, in display order: name, label key, hint key,
     * and whether the value is numeric.
     */
    const FIELDS = [
      ['billing', 'billingLabel', 'billingHint', false],
      ['baseURL', 'baseURLLabel', 'baseURLHint', false],
      ['apiKeyEnv', 'apiKeyEnvLabel', 'apiKeyEnvHint', false],
      ['purpose', 'purposeLabel', 'purposeHint', false],
      ['maxPages', 'maxPagesLabel', 'maxPagesHint', true],
      ['maxOutputChars', 'maxOutputCharsLabel', 'maxOutputCharsHint', true],
    ]

    /** The section heading a field belongs to. */
    const SECTION_OF = { billing: 'credentialSection', baseURL: 'credentialSection', apiKeyEnv: 'credentialSection' }

    /** Stored value as the draft text the control shows. */
    const asText = value => value === undefined || value === null ? '' : String(value)

    /** Whether one draft is a value the Host would accept. */
    const isInvalid = (raw, numeric) =>
      numeric && raw.trim() !== '' && !(Number.isInteger(Number(raw)) && Number(raw) >= 1)

    /**
     * Mount the OCR configuration card on the Plugins page.
     * @param ctx - the browser plugin context.
     */
    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'tool-ocr: dictionaries')

      /**
       * One configuration entry: a summary line on the bundle's page, and the
       * controls once the entry is opened.
       * @param props - the owner's `view` and the row's configuration form.
       */
      function ToolOcrConfig(props) {
        const { view, form } = props
        // The bundle slot renders the page only; the description above it is the summary.
        if (view !== 'page' || form === undefined) return null
        return React.createElement(ToolOcrForm, { form, t })
      }

      /**
       * The staged controls. Every edit stays a draft until one save sends all
       * of them with the revision the page read.
       * @param props - the row's configuration form and the locale reader.
       */
      function ToolOcrForm({ form, t }) {
        const snapshot = form.state
        const values = snapshot.value ?? {}
        const [drafts, setDrafts] = React.useState({})
        const [saving, setSaving] = React.useState(false)
        const [failed, setFailed] = React.useState(false)

        const textOf = name => name in drafts ? drafts[name] : asText(values[name])
        const edits = FIELDS.filter(([name]) => name in drafts && drafts[name] !== asText(values[name]))
        const dirty = edits.length > 0
        const invalid = FIELDS.some(([name, , , numeric]) => isInvalid(textOf(name), numeric))

        const edit = (name, text) => {
          setFailed(false)
          setDrafts(current => ({ ...current, [name]: text }))
        }
        const reset = name => {
          setFailed(false)
          setDrafts(current => {
            const next = { ...current }
            delete next[name]
            return next
          })
        }
        const discard = () => { setFailed(false); setDrafts({}) }
        const save = async () => {
          setSaving(true)
          setFailed(false)
          const ops = []
          for (const [name, , , numeric] of FIELDS) {
            if (!(name in drafts)) continue
            const raw = drafts[name]
            if (raw.trim() === '') { ops.push({ op: 'unset', path: [name] }); continue }
            ops.push({ op: 'set', path: [name], value: numeric ? Number(raw) : raw })
          }
          let accepted = false
          try { accepted = await form.mutate(ops, snapshot.revision) }
          catch (_refused) { accepted = false }
          setSaving(false)
          if (accepted) setDrafts({})
          else setFailed(true)
        }

        const control = ([name, labelKey, hintKey, numeric]) => React.createElement(SettingsValueField, {
          key: name,
          id: `tool-ocr-${name}`,
          label: t(labelKey),
          hint: t(hintKey),
          text: textOf(name),
          overridden: name in drafts && drafts[name] !== asText(values[name]),
          invalid: isInvalid(textOf(name), numeric),
          overriddenLabel: t('overridden'),
          resetLabel: t('reset'),
          invalidLabel: t('invalid'),
          disabled: snapshot.writable === false,
          onEdit: text => edit(name, text),
          onReset: () => reset(name),
        })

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
          }
          children.push(control(field))
        }

        return React.createElement(SettingsForm, {
          labels: {
            unavailable: t('unavailable'),
            readOnly: t('readOnly'),
            saveFailed: t('saveFailed'),
            save: t('save'),
            saving: t('saving'),
          },
          state: {
            available: snapshot.status === 'ready',
            writable: snapshot.writable !== false,
            dirty,
            invalid,
            saving,
            failed,
          },
          onSave: () => { void save() },
          onDiscard: discard,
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
